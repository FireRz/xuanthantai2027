import { parseArgs } from "node:util";
import { constants, setPriority } from "node:os";
import { existsSync } from "node:fs";
import {
  appendFile,
  readFile,
  writeFile,
  mkdir,
  rm,
  readdir,
  rmdir,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { defaults } from "./aggregate";
import { run } from "./export";
import { localDay } from "./sources";
import { enabled, upload } from "./feed-client";
import { randomUUID } from "node:crypto";
import { notify, type Report } from "./notify";
import { cleanOutputs } from "./retention";

const runId = randomUUID();
const report: Report = { runId, state: "Chưa ghi", detail: "" };
let log = join(defaults.out, localDay(Date.now()) + ".jsonl");
let notified = false;
async function reportOnce() {
  if (notified || !process.argv.includes("--scheduled") || !report.detail) return;
  notified = true;
  await notify(log, report).catch(() => console.error("Không ghi được nhật ký thông báo"));
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const path = z.string().min(1);
const schema = z
  .object({
    orderFile: path,
    webExportPath: path,
    stockFile: path,
    receiptDir: path,
    saleDir: path,
    out: path,
    time,
    cutoff: time,
    timeoutMinutes: z.number().int().min(1).max(120),
    staleDays: z.number().nonnegative(),
    retentionDays: z.number().int().nonnegative(),
    webExportMaxDays: z.number().nonnegative(),
    maxAnomalies: z.number().int().nonnegative(),
    materialTypes: z.array(path).min(1),
    ignoredPlants: z.array(path),
    ignoredPlantReasons: z.record(path, path),
  })
  .strict();

async function main() {
  setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL);
  const { values } = parseArgs({
    options: {
      out: { type: "string" },
      "dry-run": { type: "boolean" },
      scheduled: { type: "boolean" },
    },
  });
  const file = "D:/AutoFeed/config.json";
  const config = schema.parse({
    ...defaults,
    ...(existsSync(file) ? JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, "")) : {}),
    ...(values.out ? { out: values.out } : {}),
  });
  const now = Date.now(),
    day = localDay(now),
    clock = new Date(now + 7 * 3600000).toISOString().slice(11, 16);
  await mkdir(config.out, { recursive: true });
  const lock = join(config.out, ".lock");
  log = join(config.out, day + ".jsonl");
  const once = join(config.out, day + ".run-once");
  const requested = values.scheduled && existsSync(once);
  const send = values.scheduled && !values["dry-run"] && (await enabled());
  if (values.scheduled && !requested && existsSync(log)) {
    const events = (await readFile(log, "utf8"))
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    if (
      events.some((e) => e.scheduled && e.event === (send ? "uploaded" : "published")) ||
      (clock > config.cutoff &&
        events.some((e) => e.scheduled && (!send || e.event === "upload-failed")))
    )
      return;
  }
  if (existsSync(lock)) {
    const [owner] = await readdir(lock);
    const pid = Number(owner);
    if (!Number.isSafeInteger(pid) || pid <= 0) throw Error("Khóa không hợp lệ");
    try {
      process.kill(pid, 0);
      throw Error("Đang chạy PID " + pid);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
    }
    await unlink(join(lock, owner));
    await rmdir(lock);
  }
  await mkdir(lock);
  const owner = join(lock, String(process.pid));
  await writeFile(owner, "", { flag: "wx" });
  let cleanup: Promise<void> | undefined;
  const finish = () =>
    (cleanup ??= cleanOutputs(config.out, config.retentionDays, now).catch((error) =>
      console.error("Không thể dọn bản cũ", String(error)),
    ));
  const timer = setTimeout(async () => {
    console.error("Quá thời gian chạy");
    report.detail = "Quá thời gian chạy. Kiểm tra nhật ký AutoFeed.";
    await finish();
    await reportOnce();
    process.exit(1);
  }, config.timeoutMinutes * 60000);
  try {
    if (requested) await unlink(once);
    const result = await run(
      config,
      !!values["dry-run"],
      now,
      undefined,
      !!values.scheduled,
      runId,
    );
    console.log(result.dir);
    if (result.error) {
      report.detail =
        "Lỗi xuất dữ liệu · " + result.error.split(/[:][ ](?:[A-Za-z]:|\\\\)/)[0].slice(0, 200);
      throw Error(result.error);
    }
    if (send) {
      const logUpload = (event: string, details: object = {}) =>
        appendFile(
          log,
          JSON.stringify({
            runId: result.runId,
            event,
            at: new Date(),
            scheduled: true,
            ...details,
          }) + "\n",
        );
      try {
        report.detail = "Không gửi được dữ liệu. Kiểm tra nguồn, cấu hình và credential.";
        const receipt = await upload(
          result.dir,
          true,
          undefined,
          join(config.out, "last-upload.xlsx"),
          report,
        );
        if (receipt) await logUpload("uploaded", receipt);
        else report.detail = "";
      } catch (e) {
        if (report.state === "Đã ghi") report.detail += "\nLỗi lưu kết quả trên máy.";
        await logUpload("upload-failed", { state: report.state, reason: report.detail });
        throw e;
      }
    }
  } finally {
    clearTimeout(timer);
    await finish();
    await rm(owner, { force: true });
    await rmdir(lock);
  }
}
main()
  .catch((e) => {
    if (!report.detail)
      report.detail = "Lỗi tác vụ AutoFeed. Kiểm tra cấu hình và nhật ký trên máy.";
    console.error(String(e));
    process.exitCode = 1;
  })
  .finally(reportOnce);
