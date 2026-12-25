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

test("đổi dịp sau khi cuộn giữ hàng tab tại vị trí cũ", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("scope-label")).toBeVisible();
  const tabs = page.getByTestId("occasion-tabs");
  await page.evaluate(() => window.scrollTo({ top: 80, behavior: "instant" }));
  const scrollY = () => page.evaluate(() => window.scrollY);
  const tabTop = () => tabs.evaluate((nav) => nav.getBoundingClientRect().top);
  const bannerHeight = () =>
    page.locator("header:has(h1)").evaluate((header) => header.getBoundingClientRect().height);
  const initialHeight = await bannerHeight();
  const before = await tabTop();
  expect(await scrollY()).toBe(80);

  for (const name of ["Valentine", "Xuân Thần Tài"]) {
    const tab = tabs.getByRole("link", { name });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveURL(name === "Valentine" ? /\?dip=valentine$/ : /\/$/);
    await expect(page.getByTestId("scope-label")).toBeVisible();
    expect(await bannerHeight()).toBe(initialHeight);
    expect(await scrollY()).toBe(80);
    expect(await tabTop()).toBeCloseTo(before, 0);
  }
});

test("tab dịp phản hồi bằng bàn phím trước khi dữ liệu về, rồi nút Back khôi phục tab", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const tabs = page.getByTestId("occasion-tabs");
  const thanTai = tabs.getByRole("link", { name: "Xuân Thần Tài" });
  const valentine = tabs.getByRole("link", { name: "Valentine" });
  const results = page.locator("#ket-qua");
  await expect(page.getByTestId("scope-label")).toBeVisible();

  const { promise: responseGate, resolve: release } = Promise.withResolvers<void>();
  await page.route(/\?dip=valentine(?:&|$)/, async (route) => {
    await responseGate;
    await route.continue();
  });
  try {
    const request = page.waitForRequest(/\?dip=valentine(?:&|$)/);
    await valentine.press("Enter");
    await request;
    await expect(valentine).toHaveAttribute("aria-current", "page");
    await expect(thanTai).not.toHaveAttribute("aria-current", "page");
    await expect(results).toHaveAttribute("aria-busy", "true");
    await expect(results).toHaveCSS("opacity", "0.4");
    await expect(page).toHaveURL(/\/$/);
  } finally {
    release();
  }

  await expect(page).toHaveURL(/\?dip=valentine$/);
  await expect(results).toHaveAttribute("aria-busy", "false");
  await expect(results).toHaveCSS("opacity", "1");
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(thanTai).toHaveAttribute("aria-current", "page");
});

test("mở Valentine trong tab mới không đổi dịp hiện tại", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "Tổ hợp phím mở tab mới dùng trên máy tính");
  await page.goto("/");
  const tabs = page.getByTestId("occasion-tabs");
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    tabs.getByRole("link", { name: "Valentine" }).click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await expect(popup).toHaveURL(/\?dip=valentine$/);
  await expect(page).toHaveURL(/\/$/);
  await expect(tabs.getByRole("link", { name: "Xuân Thần Tài" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("#ket-qua")).toHaveAttribute("aria-busy", "false");
});

test("xóa lọc vẫn ở dịp Valentine", async ({ page }) => {
  await page.goto("/?dip=valentine&q=khongco");
  await page.getByTestId("empty-state").getByRole("link", { name: "Xóa lọc" }).click();
  await expect(page).toHaveURL(/\/\?dip=valentine(?:#san-pham)?$/);
});

test("banner Valentine tải đúng một ảnh theo chiều rộng và giữ tỉ lệ như Tết", async ({
  page,
  isMobile,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/brand/valentine-banner-")) requests.push(path);
  });
  const heading = page.getByRole("heading", { name: "Valentine 2027", exact: true });
  const banner = page.locator("header").filter({ has: heading });
  const image = banner.locator("img");
  for (const width of isMobile ? [375, 639] : [640, 768, 1440, 2560]) {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto("/?dip=valentine");
    await expect(banner).toBeVisible();
    const box = (await banner.boundingBox())!;
    expect(box.width).toBe(width);
    const height = width < 640 ? 900 : 640;
    expect(box.height).toBeCloseTo((width * height) / 2400, 1);
    const src = `/brand/valentine-banner-2400x${height}.webp`;
    expect(requests.splice(0)).toEqual([src]);
    const natural = await image.evaluate((img) => [img.naturalWidth, img.naturalHeight]);
    expect(natural).toEqual([2400, height]);
  }
});

test("banner Valentine chỉ chạy hiệu ứng khi cho phép chuyển động", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?dip=valentine");
  const canvas = page.locator("header canvas");
  await expect(canvas).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
  await expect(page.locator("header picture img")).toBeVisible();
});
