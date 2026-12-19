import { it, expect, vi } from "vitest";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notify, type Report } from "../../scripts/auto-feed/notify";
it("chỉ thông báo khi có cảnh báo hoặc lỗi và không ghi địa chỉ vào nhật ký", async () => {
  const dir = await mkdtemp(join(tmpdir(), "notify-"));
  try {
    const config = join(dir, "upload.json"),
      log = join(dir, "log.jsonl");
    const send = vi.fn();
    const report: Report = { runId: "run-id", state: "Đã ghi", detail: "" };
    await writeFile(config, "{}");
    await notify(log, report, config, send);
    expect(send).not.toHaveBeenCalled();
    report.detail = "Cảnh báo · CH01 · Tồn giảm 10 → 7";
    await notify(log, report, config, send);
    expect(send).not.toHaveBeenCalled();
    expect(await readFile(log, "utf8")).toContain("notify-skipped");
    const to = "fixture@example.invalid";
    await writeFile(config, JSON.stringify({ notifyEmail: to }));
    await notify(log, report, config, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].body).toContain(report.detail);
    await notify(
      log,
      { ...report, state: "Chưa ghi", detail: "NHẬP thiếu nhóm/tháng" },
      config,
      send,
    );
    expect(send.mock.calls[1][0].body).toContain("Chưa ghi");
    expect(send.mock.calls[1][0].body).toContain(report.runId);
    await notify(log, report, config, () => {
      throw Error("Outlook offline");
    });
    const events = await readFile(log, "utf8");
    expect(events).toContain("notify-failed");
    expect(events).not.toContain(to);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
