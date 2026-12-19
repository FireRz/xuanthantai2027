import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

async function upload() {
  const {
    values,
    positionals: [dir],
  } = parseArgs({
    options: {
      apply: { type: "boolean" },
      config: { type: "string", default: "D:/AutoFeed/upload.json" },
    },
    allowPositionals: true,
  });
  const config = JSON.parse(await readFile(values.config, "utf8"));
  if (config.autoApply !== true) {
    console.log("Đã tắt gửi dữ liệu");
    return;
  }
  const url = new URL(config.url);
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/api/auto-feed" ||
    url.username ||
    url.password ||
    url.search ||
    !dir
  )
    throw Error("config");
  const m = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  if (m.error || (values.apply && m.dryRun)) throw Error("manifest");
  const bytes = await readFile(join(dir, "import.xlsx"));
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)]), "import.xlsx");
  form.set(
    "manifest",
    JSON.stringify({
      day: m.day,
      runId: m.runId,
      apply: !!values.apply,
      yearRollover: m.yearRollover === true,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      pairs: m.exportedPairs.length,
      totals: m.totals,
      files: m.files
        .filter((f: { key?: string }) => f.key)
        .map((f: { key: string; source: string; hash: string; stats?: { rows: number } }) => ({
          key: f.key,
          source: f.source,
          hash: f.hash,
          rows: f.stats?.rows ?? 0,
        })),
    }),
  );
  const token = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      ". ./scripts/auto-feed/credential.ps1; [FeedCredential]::Read()",
    ],
    { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
  ).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) throw Error("credential");
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    body: form,
    headers: { Authorization: "Bearer " + token, "x-feed-time": String(Date.now()) },
    signal: AbortSignal.timeout(95000),
  });
  console.log(m.runId, response.status);
  if (!response.ok) process.exitCode = 1;
}
upload().catch(() => {
  console.error("Không gửi được. Kiểm tra cấu hình, file xuất và Windows Credential Manager.");
  process.exitCode = 1;
});
