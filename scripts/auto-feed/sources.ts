import { readdir, stat } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Config, Source, Feed } from "./aggregate";

export const localDay = (ms: number) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
export const dataDay = (runDay: string) =>
  new Date(Date.parse(runDay) - 86400000).toISOString().slice(0, 10);
export interface Input {
  path: string;
  source: Source;
  key: string;
  skip?: string;
  bytes?: number;
  mtime?: string;
  hash?: string;
  copy?: string;
  stats?: Awaited<ReturnType<Feed["add"]>>;
}
export function receiptKey(name: string) {
  const m = /^\d+\.\s*NHẬP\s+(1000|5000)\s+01\.(0[1-9]|1[0-2])\.(\d{4})\.xlsx$/iu.exec(
    name.normalize(),
  );
  return m ? [m[3], m[2], m[1]].join("-") : null;
}
export async function discover(c: Config, runDay: string, files: Input[], warnings: string[] = []) {
  const day = dataDay(runDay);
  files.push(
    { path: c.orderFile, key: "ordered", source: "ordered" },
    { path: c.stockFile, key: "stock", source: "stock" },
    { path: join(c.saleDir, day.slice(0, 4) + ".xlsm"), key: "sold", source: "sold" },
  );
  const missing = new Set<string>();
  for (let y = 2026; y <= Number(day.slice(0, 4)); y++)
    for (let m = 1; m <= 12; m++) {
      const period = y + "-" + String(m).padStart(2, "0");
      if (period <= day.slice(0, 7))
        for (const group of ["1000", "5000"]) missing.add(period + "-" + group);
    }
  const unknown: string[] = [];
  async function list(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const name = entry.name.normalize(),
        path = join(dir, entry.name);
      if (entry.isDirectory() && name.toUpperCase() === "NHẬP_NO UPDATE" && dir === c.receiptDir) {
        await list(path);
        continue;
      }
      if (!entry.isFile()) continue;
      const key = receiptKey(name);
      const input: Input = { path, key: key ?? "", source: "received" };
      files.push(input);
      if (!key) {
        input.skip = "Ngoài mẫu";
        if (
          !/^~\$|VMTL/i.test(name) &&
          /nh[aậ]p|1000|5000/iu.test(name) &&
          !/[-.]\d{2}\.\d{2}\.(?:2[2-5]|202[2-5])(?: 13 TỈNH)?\.xlsx$/iu.test(name)
        )
          unknown.push(name);
      } else if (key < "2026" || key.slice(0, 7) > day.slice(0, 7)) input.skip = "Ngoài kỳ";
      else missing.delete(key);
    }
  }
  await list(c.receiptDir);
  const current = [...missing].filter((k) => k.startsWith(day.slice(0, 7)));
  if (current.length) warnings.push("Thiếu file NHẬP tháng hiện tại: " + current.join(", "));
  if (unknown.length || missing.size)
    throw Error("NHẬP thiếu nhóm/tháng [" + [...missing] + "] tên lạ [" + unknown + "]");
}

export function freshness(f: Input, now: number, c: Config) {
  const time = Date.parse(f.mtime!);
  if (f.source === "sold" || f.source === "stock") {
    if (localDay(time) !== localDay(now)) throw Error("Chưa cập nhật hôm nay: " + f.path);
  } else if (
    (f.source !== "received" || f.key.startsWith(dataDay(localDay(now)).slice(0, 7))) &&
    now - time > c.staleDays * 86400000
  )
    return "File cũ: " + f.path;
}

async function metadata(path: string) {
  const s = await stat(path);
  if (!s.isFile() || !s.size) throw Error("File rỗng: " + path);
  return { bytes: s.size, mtime: s.mtime.toISOString() };
}
export async function snapshot(
  feed: Feed,
  files: Input[],
  dir: string,
  now: number,
  wait: (ms: number) => Promise<void> = delay,
) {
  const active = files.filter((f) => !f.skip);
  for (const f of active) Object.assign(f, await metadata(f.path));
  await wait(60000);
  const verify = async (f: Input) => {
    const s = await metadata(f.path);
    if (s.bytes !== f.bytes || s.mtime !== f.mtime) throw Error("File đang thay đổi: " + f.path);
  };
  const seen = new Map<string, string>();
  for (const [i, f] of active.entries()) {
    await verify(f);
    const warning = freshness(f, now, feed.config);
    if (warning) feed.warnings.push(warning);
    const dest = join(dir, String(i));
    const hash = createHash("sha256");
    // libuv opens ordinary files on Windows with shared read, write and delete access.
    const stream = createReadStream(f.path);
    stream.on("data", (bytes) => hash.update(bytes));
    await pipeline(stream, createWriteStream(dest, { flags: "wx" }));
    await verify(f);
    if (stream.bytesRead !== f.bytes) throw Error("Sao chép thiếu: " + f.path);
    f.hash = hash.digest("hex");
    if (seen.has(f.key)) {
      if (seen.get(f.key) !== f.hash) throw Error("Trùng kỳ khác SHA-256: " + f.key);
      f.skip = "Trùng SHA-256";
    } else {
      seen.set(f.key, f.hash);
      f.copy = dest;
    }
  }
  for (const f of active) await verify(f);
}
