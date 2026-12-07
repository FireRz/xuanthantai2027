import { expect, test } from "@playwright/test";

test("mở danh mục Thần Tài theo mặc định và đổi sang Valentine", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Dịp" });
  await expect(tabs.getByRole("link", { name: "Xuân Thần Tài" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const valentine = tabs.getByRole("link", { name: "Valentine" });
  await valentine.click();
  await expect(page).toHaveURL(/[?&]dip=valentine/);
  await expect(valentine).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Valentine 2027", exact: true })).toHaveCount(1);
});

test("xóa lọc vẫn ở dịp Valentine", async ({ page }) => {
  await page.goto("/?dip=valentine&q=khongco");
  await page.getByTestId("empty-state").getByRole("link", { name: "Xóa lọc" }).click();
  await expect(page).toHaveURL(/\/\?dip=valentine(?:#san-pham)?$/);
});

test("banner Valentine giữ tỉ lệ 8:3 ở khổ máy tính bảng", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/?dip=valentine");
  const heading = page.getByRole("heading", { name: "Valentine 2027", exact: true });
  const banner = page.locator("header").filter({ has: heading });
  await expect(banner).toBeVisible();
  const box = (await banner.boundingBox())!;
  expect(box.width / box.height).toBeGreaterThan(2.6);
  expect(box.width / box.height).toBeLessThan(2.75);
});
