import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { prisma } from "../../src/server/db";
import { createTestAdmin, login } from "./helpers";
test("Quản trị xem trước và xác nhận khôi phục", async ({ page }) => {
  const admin = await createTestAdmin(),
    runId = randomUUID();
  try {
    await prisma.importRun.create({
      data: {
        runId,
        day: "2026-01-01",
        hash: "test",
        status: "applied",
        pairs: 2,
        delta: 1,
        note: "Cảnh báo · CH01 · Tồn giảm 10 → 7",
      },
    });
    await login(page, admin.username, admin.password);
    await page.waitForURL(/\/admin/);
    await page.getByRole("link", { name: "Nhập tự động" }).click();
    const item = page.getByRole("listitem").filter({ hasText: runId });
    await expect(item).toContainText("2 cặp · 1 cặp thay đổi");
    await expect(item).toContainText("Cảnh báo · CH01 · Tồn giảm 10 → 7");
    await item.getByText("Xem trước khôi phục").click();
    await expect(page.getByText(/0 xung đột/)).toBeVisible();
    await page.getByRole("button", { name: "Xác nhận khôi phục" }).click();
    await expect(item).toContainText("Đã khôi phục");
  } finally {
    await prisma.importRun.deleteMany({ where: { runId } });
    await admin.cleanup();
  }
});
