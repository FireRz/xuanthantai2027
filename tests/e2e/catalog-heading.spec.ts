import { expect, test } from "@playwright/test";
import { prisma } from "../../src/server/db";

test.afterAll(() => prisma.$disconnect());

for (const numbers of [false, true])
  for (const list of [false, true])
    for (const allocated of [false, true]) {
      const title = [
        "Tất cả sản phẩm",
        numbers ? "Số liệu" : "Hình ảnh",
        list ? "Bảng" : "Lưới",
        allocated ? "Chỉ mã được phân hàng" : "Tất cả mã",
      ].join(" · ");

      test(title, async ({ page, isMobile }) => {
        const expected = await prisma.product.findMany({
          where: {
            active: true,
            occasion: "THAN_TAI",
            quantities: allocated
              ? {
                  some: {
                    store: { code: "CH001" },
                    OR: [
                      { qtyOrdered: { gt: 0 } },
                      { qtyReceived: { gt: 0 } },
                      { qtyStock: { gt: 0 } },
                      { qtySold: { gt: 0 } },
                    ],
                  },
                }
              : undefined,
          },
          select: { sku: true },
          orderBy: { sku: "asc" },
          take: 24,
        });
        const query = new URLSearchParams({
          store: "CH001",
          xem: numbers ? "so" : "hinh",
          view: list ? "list" : "grid",
          all: allocated ? "0" : "1",
        });
        await page.goto("/?" + query);
        const heading = page.locator("#sp-heading");
        await expect(heading).toHaveText(title);
        await expect(page.getByTestId("photo-switch")).toBeChecked({ checked: numbers });
        await expect(page.getByTestId("all-switch")).toBeChecked({ checked: allocated });
        const items = page.getByTestId(list ? "product-row" : "product-card");
        await expect(items).toHaveCount(expected.length);
        expect(
          await items.evaluateAll((rows) => rows.map((r) => r.getAttribute("data-sku"))),
        ).toEqual(expected.map((row) => row.sku));
        const metrics = list
          ? page.getByRole("columnheader", { name: "BPH", exact: true })
          : page.getByRole("progressbar");
        if (numbers) await expect(metrics.first()).toBeVisible();
        else await expect(metrics).toHaveCount(0);
        const controls = page.getByTestId("catalog-controls");
        const h = (await heading.boundingBox())!;
        const bar = (await controls.boundingBox())!;
        if (isMobile) expect(bar.y).toBeGreaterThanOrEqual(h.y + h.height);
        else expect(Math.abs(bar.y + bar.height / 2 - h.y - h.height / 2)).toBeLessThan(2);
        expect(await controls.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(isMobile);
        for (const item of await controls.locator("button,a").all()) {
          const rect = (await item.boundingBox())!;
          expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
      });
    }

test("Đổi cả ba điều khiển liên tiếp giữ danh sách trong lúc tải", async ({ page }) => {
  await page.goto("/?store=CH001");
  await expect(page.getByTestId("product-grid")).toBeVisible();
  await page.evaluate(() => {
    const root = document.querySelector("#ket-qua")!;
    const check = () => {
      if (
        !root.isConnected ||
        !root.querySelector('[data-testid="product-grid"],[data-testid="product-table"]') ||
        root.querySelector('[aria-label="Đang tải sản phẩm"]')
      )
        document.body.dataset.flashed = "true";
    };
    new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByTestId("photo-switch").click();
  await page.getByRole("link", { name: "Bảng", exact: true }).click();
  await page.getByTestId("all-switch").click();
  await expect(page.locator("#sp-heading")).toHaveText(
    "Tất cả sản phẩm · Số liệu · Bảng · Tất cả mã",
  );
  await expect(page.getByTestId("scope-label")).toContainText("3.000 SP");
  await expect(page.getByRole("columnheader", { name: "BPH", exact: true })).toBeVisible();
  expect(await page.locator("body").getAttribute("data-flashed")).toBeNull();
  for (const id of [
    "export-button",
    "export-button-mobile",
    "product-link",
    "footer-analytics-link",
  ]) {
    const href = await page.getByTestId(id).first().getAttribute("href");
    const query = new URL(href!, page.url()).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({
      store: "CH001",
      xem: "so",
      view: "list",
      all: "1",
    });
  }
  await page.getByTestId("product-link").first().click();
  await expect(page.getByTestId("product-dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("product-dialog")).toHaveCount(0);
  await expect(page.locator("#sp-heading")).toHaveText(
    "Tất cả sản phẩm · Số liệu · Bảng · Tất cả mã",
  );
});
