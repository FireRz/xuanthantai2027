import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import type { Report } from "./notify";

export const defaultConfig = "D:/AutoFeed/upload.json";
export function blockingReason(
  m: {
    error?: string;
    dryRun?: boolean;
    anomalies?: number;
    catalogSummary?: { unmatched?: number };
    warnings?: string[];
  },
  apply: boolean,
) {
  if (m.error) return "Lượt xuất có lỗi. Xem report.md.";
  if (!apply) return;
  if (m.dryRun) return "Không thể ghi lượt chỉ dùng để xem thử.";
  if (m.anomalies) return "Có " + m.anomalies + " dòng số lượng bất thường.";
  if (m.catalogSummary?.unmatched)
    return "Có " + m.catalogSummary.unmatched + " cặp có mã cửa hàng lạ.";
  // Bán và Tồn sai ngày đã bị từ chối khi xuất. Tuổi file Đặt/NHẬP chỉ để báo cáo.
  return m.warnings?.find((w) => w.startsWith("CẢNH BÁO:"));
}
export async function enabled(path = defaultConfig) {
  return (
    existsSync(path) &&
    JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")).autoApply === true
  );
}
/** Không gửi kỳ chưa tới hoặc bản trùng mà bước đọc đã bỏ qua. */
export function includedSource(f: { key?: string; skip?: string }) {
  return Boolean(f.key && !f.skip);
}
export async function upload(
  dir: string,
  apply: boolean,
  path = defaultConfig,
  baseline?: string,
  report?: Report,
) {
  if (report) report.detail = "Không đọc được cấu hình gửi upload.json hoặc URL không hợp lệ.";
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
  if (report) report.detail = "Không đọc được manifest.json của lượt xuất.";
  const m = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  const reason = blockingReason(m, apply);
  if (reason) {
    if (report) report.detail = reason;
    throw Error(reason);
  }
  if (report) report.detail = "Không đọc được import.xlsx hoặc dữ liệu manifest không đầy đủ.";
  const bytes = await readFile(join(dir, "import.xlsx"));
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
        .filter(includedSource)
        .map((f: { key: string; source: string; hash: string; stats?: { rows: number } }) => ({
          key: f.key,
          source: f.source,
          hash: f.hash,
          rows: f.stats?.rows ?? 0,
        })),
    }),
  );
  if (report) report.detail = "Không đọc được token XTT-AutoFeed trong Windows Credential Manager.";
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
  if (report) {
    report.state = "Chưa xác nhận ghi";
    report.detail = "Không nhận được xác nhận từ web. Kiểm tra lịch sử trước khi thử lại.";
  }
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    body: form,
    headers: { Authorization: "Bearer " + token, "x-feed-time": String(Date.now()) },
    signal: AbortSignal.timeout(95000),
  }).catch((error) => {
    if (report) {
      const code = error.cause?.code;
      const detail =
        error.name === "TimeoutError"
          ? "Quá 95 giây chờ phản hồi"
          : "Lỗi kết nối" +
            (typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? " (" + code + ")" : "");
      report.detail = detail + ". Kiểm tra lịch sử trên web trước khi gửi lại.";
    }
    throw error;
  });
  if (report && !response.ok) {
    if (response.status < 500) report.state = "Chưa ghi";
    const reasons: Record<number, string> = {
      400: "File hoặc manifest không hợp lệ",
      401: "Kiểm tra token và đồng hồ máy",
      409: "Trùng runId khác nội dung",
      413: "File vượt giới hạn",
      429: "Quá số lần gửi",
    };
    report.detail =
      "Web trả HTTP " +
      response.status +
      " · " +
      (reasons[response.status] ?? "Kiểm tra lịch sử trên web");
  }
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
  if (report) {
    if (response.ok && result.status === "applied") {
      report.state = "Đã ghi";
      report.detail = result.note || "";
    } else if (result.status === "blocked") {
      report.state = "Chưa ghi";
      report.detail = "Web từ chối · " + result.note;
    }
  }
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
