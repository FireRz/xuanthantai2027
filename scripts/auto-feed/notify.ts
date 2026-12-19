import { execFileSync } from "node:child_process";
import { readFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { defaultConfig } from "./feed-client";

export type Report = {
  runId: string;
  state: "Đã ghi" | "Chưa ghi" | "Chưa xác nhận ghi";
  detail: string;
};
export function summary(report: Report) {
  const lines = report.detail.trim().split("\n");
  return {
    subject: "[AutoFeed] " + report.state + " · " + report.runId.slice(0, 8),
    body: [
      report.state,
      "Lượt " + report.runId,
      ...lines.slice(0, 12),
      ...(lines.length > 12
        ? ["Còn " + (lines.length - 12) + " cảnh báo. Xem Quản trị → Nhập tự động."]
        : []),
    ].join("\r\n"),
  };
}
function outlook(message: ReturnType<typeof summary> & { to: string }) {
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      join(__dirname, "notify.ps1"),
    ],
    {
      input: Buffer.from(JSON.stringify(message)).toString("base64"),
      windowsHide: true,
      stdio: ["pipe", "ignore", "ignore"],
      timeout: 30000,
    },
  );
}
export async function notify(log: string, report: Report, config = defaultConfig, send = outlook) {
  if (!report.detail.trim()) return;
  let event = "notify-failed";
  try {
    const settings = JSON.parse((await readFile(config, "utf8")).replace(/^\uFEFF/, ""));
    const email = z.email().safeParse(settings.notifyEmail);
    if (!email.success) event = "notify-skipped";
    else {
      send({ to: email.data, ...summary(report) });
      event = "notify-sent";
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") event = "notify-skipped";
  }
  const warning =
    event === "notify-skipped"
      ? "Thiếu hoặc sai notifyEmail, chưa gửi thư"
      : event === "notify-failed"
        ? "Không gửi được thư qua Outlook"
        : undefined;
  if (warning) console.warn(warning);
  await appendFile(
    log,
    JSON.stringify({ at: new Date(), scheduled: true, event, runId: report.runId, warning }) + "\n",
  );
}
