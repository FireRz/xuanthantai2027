import { expect, test } from "@playwright/test";

test("banner Tết tải đúng một ảnh, giữ nguyên tỉ lệ và chữ trong khung", async ({
  page,
  isMobile,
}, testInfo) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/brand/tet-banner-")) requests.push(path);
  });
  const banner = page.locator("header").filter({ has: page.getByTestId("branch-name") });
  for (const width of isMobile ? [375, 414, 639] : [640, 768, 1024, 1280, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const height = isMobile ? 900 : 640;
    const src = isMobile ? "/brand/tet-banner-2400x900.webp" : "/brand/tet-banner-2400x640.webp";
    await expect(banner.locator("canvas").first()).toHaveAttribute("height", String(height));
    await page.evaluate(() => document.fonts.ready);
    const metrics = await banner.evaluate((el) => {
      const img = el.querySelector("img")!;
      const frame = el.getBoundingClientRect();
      return {
        width: frame.width,
        height: frame.height,
        natural: [img.naturalWidth, img.naturalHeight],
        priority: img.fetchPriority,
        titleWidth: el.querySelector("h1")!.getBoundingClientRect().width,
        overflow: document.documentElement.scrollWidth - innerWidth,
        fits: Array.from(el.querySelectorAll("h1,p")).every((line) => {
          const rect = line.getBoundingClientRect();
          return (
            !rect.width ||
            (Math.abs(rect.left + rect.right - frame.left - frame.right) <= 2 &&
              rect.top >= frame.top &&
              rect.bottom <= frame.bottom &&
              rect.left >= frame.left &&
              rect.right <= frame.right)
          );
        }),
      };
    });
    expect(metrics.width).toBe(width);
    expect(metrics.height).toBeCloseTo((width * height) / 2400, 1);
    expect(metrics.natural).toEqual([2400, height]);
    expect(metrics.priority).toBe("high");
    // Đuôi mây bên phải bắt đầu ở 75% chiều rộng ảnh máy tính.
    if (!isMobile) expect(metrics.titleWidth).toBeLessThan(width * 0.5);
    expect(metrics.overflow).toBe(0);
    expect(metrics.fits).toBe(true);
    expect(requests.splice(0)).toEqual([src]);
    await banner.screenshot({
      path: testInfo.outputPath(`banner-${width}.png`),
      animations: "disabled",
    });
  }
});
