import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { readWorkbook } from "../../src/server/import/read-workbook";

export const defaultConfig = "D:/AutoFeed/upload.json";
export async function checkCumulative(previous: Buffer, current: Buffer, yearRollover = false) {
  const rows = async (buffer: Buffer) => {
    const data = await readWorkbook(buffer, true);
    if (!data.quantities?.rows.length || data.quantities.missingColumns.length)
      throw Error("Thiếu SoLuong");
    return new Map(
      data.quantities.rows.map(({ cells }) => [JSON.stringify([cells.sku, cells.store]), cells]),
    );
  };
  const next = await rows(current);
  for (const [key, before] of await rows(previous)) {
    const after = next.get(key);
    for (const field of ["ordered", "received", "sold"] as const) {
      if (field === "sold" && yearRollover) continue;
      if (!after || !(Number(after[field]) >= Number(before[field])))
        throw Error("Giảm lũy kế " + field + " " + key);
    }
  }
}
export async function enabled(path = defaultConfig) {
  return (
    existsSync(path) &&
    JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")).autoApply === true
  );
}
export async function upload(dir: string, apply: boolean, path = defaultConfig, baseline?: string) {
  const config = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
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
  if (
    m.error ||
    (apply &&
      (m.dryRun ||
        m.anomalies ||
        m.catalogSummary?.unmatched ||
        m.warnings?.some((w: string) => w.startsWith("CẢNH BÁO:") || w.startsWith("File cũ:"))))
  )
    throw Error("Nguồn có cảnh báo chặn");
  const bytes = await readFile(join(dir, "import.xlsx"));
  if (apply && baseline)
    await checkCumulative(await readFile(baseline), bytes, m.yearRollover === true);
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)]), "import.xlsx");
  form.set(
    "manifest",
    JSON.stringify({
      day: m.day,
      runId: m.runId,
      apply: !!apply,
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
  const result = await response.json();
  const receipt = {
    runId: m.runId,
    http: response.status,
    status: result.status,
    pairs: result.pairs,
    delta: result.delta,
    note: result.note,
  };
  console.log(JSON.stringify(receipt));
  if (result.runId !== m.runId) throw new Error("runId");
  await writeFile(join(dir, "upload-result.json"), JSON.stringify(receipt, null, 2));
  if (!response.ok || result.status !== (apply ? "applied" : "preview") || result.pairs !== m.pairs)
    throw Error("upload");
  if (apply && baseline) {
    const tmp = baseline + "." + m.runId + ".tmp";
    await writeFile(tmp, bytes);
    await rename(tmp, baseline);
  }
  return receipt;
}
