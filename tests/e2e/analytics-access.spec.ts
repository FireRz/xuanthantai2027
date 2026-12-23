import ExcelJS from "exceljs";
import { expect, test } from "@playwright/test";
import { prisma } from "../../src/server/db";
import { clearViewerPassword, setViewerPassword } from "../../src/server/auth/viewer-pass";
import { assertLocalDatabase, createTestAdmin, login } from "./helpers";

// Quyền vào /phan-tich: admin vào thẳng (P1) và trạng thái "chưa mở" khi chưa đặt mật khẩu xem (P7).
// Spec này đổi mật khẩu xem chung nên chạy trong project *-admin (sau mobile/desktop, xem playwright.config.ts)
// để không đụng mật khẩu dùng chung có đếm tham chiếu của analytics.spec.ts. Hai project admin chạy song song
// cùng DB, nên chỉ chạy ở desktop-admin; mobile-admin bỏ qua.
test.describe.configure({ mode: "serial" });
test.skip(
  ({ isMobile }) => isMobile,
  "Chỉ chạy một project để không giẫm lên trạng thái mật khẩu chung",
);

test.beforeAll(async () => {
  assertLocalDatabase();
  await clearViewerPassword();
});
test.afterAll(async () => {
  await clearViewerPassword();
  await prisma.$disconnect();
});

test.describe("quyền vào /phan-tich", () => {
  let admin: Awaited<ReturnType<typeof createTestAdmin>>;
  test.beforeAll(async () => {
    admin = await createTestAdmin();
  });
  test.afterAll(async () => {
    await admin.cleanup();
  });

  test("chưa đặt mật khẩu xem, chưa đăng nhập → 'Trang phân tích chưa mở', không có form", async ({
    page,
  }) => {
    await clearViewerPassword();
    await page.goto("/phan-tich");
    await expect(page.getByTestId("analytics-closed")).toBeVisible();
    await expect(page.getByText("Trang phân tích chưa mở")).toBeVisible();
    await expect(page.getByTestId("viewer-password-form")).toHaveCount(0);
    await expect(page.locator("input[name=password]")).toHaveCount(0);
    await expect(page.getByTestId("summary-tiles")).toHaveCount(0);
  });

  test("admin đăng nhập, không có cookie xem → vào thẳng, kể cả khi chưa đặt mật khẩu xem", async ({
    page,
  }) => {
    await clearViewerPassword();
    await login(page, admin.username, admin.password);
    await expect(page).toHaveURL(/\/admin$/);
    expect((await page.context().cookies()).some((c) => c.name === "xtt_view")).toBe(false);
    await page.goto("/phan-tich");
    await expect(page.getByTestId("summary-tiles")).toBeVisible();
    await expect(page.getByTestId("analytics-closed")).toHaveCount(0);
  });

  test("admin đăng nhập, không có cookie xem, mật khẩu xem ĐÃ đặt → vẫn vào thẳng, không thấy form", async ({
    page,
  }) => {
    await setViewerPassword("xem-quyen-admin-2027");
    await login(page, admin.username, admin.password);
    await expect(page).toHaveURL(/\/admin$/);
    expect((await page.context().cookies()).some((c) => c.name === "xtt_view")).toBe(false);
    await page.goto("/phan-tich");
    await expect(page.getByTestId("summary-tiles")).toBeVisible();
    await expect(page.getByTestId("viewer-password-form")).toHaveCount(0);
  });
});
test("Công tắc ẩn Bán ở máy chủ, giữ Tồn và quyền quản trị", async ({ page, browser }) => {
  const key = "viewer.showSales";
  const admin = await createTestAdmin();
  const viewer = await browser.newPage();
  const row = await prisma.storeProductQty.findFirstOrThrow({
    where: { product: { sku: "AK0001" }, store: { active: true } },
    include: { store: true },
  });
  const where = { productId_storeId: { productId: row.productId, storeId: row.storeId } };
  const old = await prisma.appSetting.findUnique({ where: { key } });
  const url = "/api/product-view?sp=AK0001&sort=sold&showSales=true&store=" + row.store.code;
  const sold = 987654321;
  try {
    await prisma.appSetting.deleteMany({ where: { key } });
    await prisma.storeProductQty.update({ where, data: { qtySold: sold } });
    expect((await (await viewer.request.get(url)).json()).detail.scope.sold).toBe(sold);
    await login(page, admin.username, admin.password);
    await expect(page).toHaveURL(/\/admin$/);
    const toggle = page.getByRole("switch", { name: "Hiện số liệu bán cho người xem" });
    await expect(toggle).toBeChecked();
    page.on("dialog", (dialog) => dialog.accept());
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    const { detail } = await (await viewer.request.get(url)).json();
    expect(detail).not.toHaveProperty("totalSold");
    expect(detail.scope).not.toHaveProperty("sold");
    expect(detail.scope.stock).toBe(row.qtyStock);
    expect(detail.stores.some((s: object) => "sold" in s)).toBe(false);
    expect((await (await page.request.get(url)).json()).detail.scope.sold).toBe(sold);
    await setViewerPassword("kiem-tra-an-ban");
    await viewer.goto("/phan-tich?q=AK0001");
    await viewer.locator("input[name=password]").fill("kiem-tra-an-ban");
    await viewer.getByRole("button", { name: "Xem" }).click();
    await expect(viewer.getByTestId("summary-tiles")).toContainText("Tồn");
    await expect(viewer.getByTestId("summary-tiles")).not.toContainText("Bán");
    await expect(viewer.locator('[data-kind="sold"]')).toHaveCount(0);
    await viewer.goto("/?q=AK0001&sort=sold&sp=AK0001");
    await expect(viewer.getByTestId("store-qty-table")).toContainText("Tồn");
    await expect(viewer.getByTestId("store-qty-table")).not.toContainText("Bán");
    await expect(viewer.getByTestId("store-qty-table").locator("thead th")).toHaveText([
      "Cửa hàng",
      "BPH",
      "Về",
      "Thiếu",
      "Tồn",
      "Trạng thái",
    ]);
    await expect(viewer.getByTestId("store-qty-total").locator(":scope > *")).toHaveCount(6);
    await expect(viewer.locator('option[value="sold"]')).toHaveCount(0);
    for (const path of ["/?q=AK0001", "/?q=AK0001&view=list", "/phan-tich?q=AK0001"]) {
      for (const rsc of [false, true]) {
        const res = await viewer.request.get(path + "&sp=AK0001&sort=sold", {
          headers: rsc ? { RSC: "1" } : {},
        });
        expect(res.ok()).toBe(true);
        expect(res.headers()["content-type"]).toContain(rsc ? "text/x-component" : "text/html");
        const payload = await res.text();
        expect(payload).toContain("AK0001");
        expect(payload).not.toMatch(/987[.,]?654[.,]?321|"(?:sold|totalSold|sellRate)":\d/);
      }
    }
    const excel = await viewer.request.get("/api/export?q=AK0001&sort=sold");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await excel.body()) as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    expect(sheet.getRow(5).values).toContain("Tồn");
    expect(sheet.getRow(5).values).not.toContain("Bán");
    expect(sheet.getRow(5).values).not.toContain("% Bán");
    expect(sheet.columnCount).toBe(13);
    expect(sheet.getRow(6).values).not.toContain(sold);
    await prisma.storeProductQty.update({
      where,
      data: { qtyOrdered: 0, qtyReceived: 0, qtyStock: 0 },
    });
    const scoped = "/?q=AK0001&store=" + row.store.code;
    await viewer.goto(scoped + "&showSales=true");
    await expect(viewer.getByTestId("scope-label")).toContainText("0 SP");
    await expect(viewer.getByTestId("data-date")).not.toContainText("đã bán");
    expect((await (await viewer.request.get(url)).json()).neighbors).toBeNull();
    await viewer.goto(scoped + "&all=1");
    await expect(viewer.getByTestId("product-card")).toHaveCount(1);
    await toggle.click();
    await expect(toggle).toBeChecked();
    await viewer.goto(scoped);
    await expect(viewer.getByTestId("product-card")).toHaveCount(1);
    expect((await (await viewer.request.get(url)).json()).detail.scope.sold).toBe(sold);
  } finally {
    await prisma.storeProductQty.update({
      where,
      data: {
        qtySold: row.qtySold,
        qtyOrdered: row.qtyOrdered,
        qtyReceived: row.qtyReceived,
        qtyStock: row.qtyStock,
        updatedAt: row.updatedAt,
      },
    });
    if (old)
      await prisma.appSetting.upsert({ where: { key }, create: old, update: { value: old.value } });
    else await prisma.appSetting.deleteMany({ where: { key } });
    await viewer.close();
    await admin.cleanup();
  }
});
