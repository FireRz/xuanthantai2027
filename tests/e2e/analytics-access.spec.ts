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
  const url = "/api/product-view?xem=so&sp=AK0001&sort=sold&showSales=true&store=" + row.store.code;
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
    await viewer.goto("/?xem=so&q=AK0001&sort=sold&sp=AK0001");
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
    for (const path of [
      "/?q=AK0001",
      "/?q=AK0001&view=list",
      "/?q=AK0001&xem=so",
      "/?q=AK0001&view=list&xem=so",
      "/phan-tich?q=AK0001",
    ]) {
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
    const excel = await viewer.request.get("/api/export?xem=so&q=AK0001&sort=sold");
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

test("Quản trị đổi mặc định, URL ghi đè khi chọn khác và giữ qua popup, Phân tích", async ({
  page,
}) => {
  test.setTimeout(90000);
  const keys = ["viewer.defaultPhoto", "viewer.defaultView", "viewer.defaultAll"];
  const where = { key: { in: keys } };
  const old = await prisma.appSetting.findMany({ where });
  const admin = await createTestAdmin();
  try {
    await prisma.appSetting.deleteMany({ where });
    await login(page, admin.username, admin.password);
    await expect(page).toHaveURL(/\/admin$/);
    page.on("dialog", (dialog) => dialog.accept());
    for (const [name, initial] of [
      ["Mặc định hiển thị", false],
      ["Mặc định dạng danh sách", false],
      ["Mặc định chỉ hiện các mã được phân hàng", true],
    ] as const) {
      const toggle = page.getByRole("switch", { name, exact: true });
      await expect(toggle).toBeChecked({ checked: initial });
      await toggle.click();
      await expect(toggle).toBeChecked({ checked: !initial });
    }
    await page.goto("/");
    await expect(page.getByTestId("photo-switch")).toBeChecked();
    await expect(page.getByTestId("product-table")).toBeVisible();
    await expect(page.getByTestId("all-switch")).toHaveCount(0);
    await page.getByLabel("Cửa hàng của bạn").selectOption("CH001");
    const all = page.getByRole("switch", { name: "Chỉ hiện các mã được phân hàng" });
    await expect(all).not.toBeChecked();
    await expect(page.locator("#sp-heading")).toContainText("Tất cả mã");
    await expect(page).not.toHaveURL(/all=/);
    const total = await prisma.product.count({ where: { active: true, occasion: "THAN_TAI" } });
    const res = await page.request.get("/api/product-view?store=CH001&sp=AK0001");
    expect((await res.json()).neighbors.total).toBe(total);
    const workbook = new ExcelJS.Workbook();
    const file = await page.request.get("/api/export?store=CH001");
    await workbook.xlsx.load((await file.body()) as unknown as ArrayBuffer);
    expect(workbook.worksheets[0].rowCount - 5).toBe(total);
    await all.check();
    await expect(page).toHaveURL(/all=0/);
    await expect(page.getByTestId("export-button")).toHaveAttribute("href", /all=0/);
    await page.getByRole("link", { name: "Lưới" }).click();
    await expect(page).toHaveURL(/view=grid/);
    await page.getByTestId("photo-switch").click();
    await expect(page).toHaveURL(/xem=hinh/);
    await page.getByTestId("product-link").first().click();
    await expect(page.getByTestId("product-dialog")).toBeVisible();
    await expect(page.getByTestId("store-qty-table")).toHaveCount(0);
    await page.goBack();
    await expect(page).not.toHaveURL(/sp=/);
    await page.getByTestId("footer-analytics-link").click();
    await expect(page).toHaveURL(/phan-tich/);
    await expect(all).toBeChecked();
    await expect(page).toHaveURL(/all=0/);
    await expect(page).toHaveURL(/view=grid/);
    await expect(page).toHaveURL(/xem=hinh/);
    await page.getByRole("link", { name: "Danh mục", exact: true }).click();
    await expect(page.getByTestId("photo-switch")).not.toBeChecked();
    await expect(page.getByTestId("product-grid")).toBeVisible();
    await expect(all).toBeChecked();
    await page.goto("/?store=CH001&q=KHONG-CO");
    await expect(page.getByTestId("empty-state")).not.toContainText(
      "Chỉ hiện các mã được phân hàng",
    );
    await page.goto("/?sp=AK0001");
    await expect(page.getByTestId("store-qty-table")).toBeVisible();
  } finally {
    await prisma.$transaction([
      prisma.appSetting.deleteMany({ where }),
      prisma.appSetting.createMany({ data: old }),
    ]);
    await admin.cleanup();
  }
});
