import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../../src/server/db";
import { expectCenteredHeaders } from "./helpers";

// Chạy trên DB dev đã seed (npm run seed): ≥ 100 SP, ≥ 2 cửa hàng.

const cards = (page: Page) => page.getByTestId("product-card");
const dialog = (page: Page) => page.getByTestId("product-dialog");

test.afterAll(() => prisma.$disconnect());

test.describe("T05.3 popup chi tiết", () => {
  test("chỉ hiện ghi chú dưới giá trong popup khi sản phẩm có giá", async ({ page }) => {
    const note = "(Giá thay đổi tùy theo trọng lượng vàng)";
    for (const hasPrice of [true, false]) {
      const { sku } = await prisma.product.findFirstOrThrow({
        where: { active: true, priceVnd: hasPrice ? { not: null } : null },
        orderBy: { sku: "asc" },
        select: { sku: true },
      });
      await page.goto(`/?sp=${encodeURIComponent(sku)}`);
      const detail = page.getByTestId("product-detail");
      await expect(detail).toBeVisible();
      await expect(detail).toHaveAttribute("data-sku", sku);
      const caption = detail.getByText(note, { exact: true });
      if (hasPrice) await expect(caption).toBeVisible();
      else await expect(caption).toHaveCount(0);
      await expect(page.getByText(note, { exact: true })).toHaveCount(hasPrice ? 1 : 0);
    }
  });

  test("bấm thẻ → popup đúng SP, đủ thông tin; bố cục theo thiết bị", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/?xem=so");
    const card = cards(page).nth(2);
    const sku = (await card.getAttribute("data-sku"))!;
    await card.click();
    await expect(page).toHaveURL(new RegExp(`sp=${sku}`));
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku);
    await expect(dialog(page)).toContainText(sku);
    await expect(dialog(page).getByRole("img").first()).toBeVisible();

    const box = (await dialog(page).boundingBox())!;
    const vp = page.viewportSize()!;
    if (isMobile) {
      expect(Math.round(box.width)).toBe(vp.width);
      expect(Math.round(box.height)).toBe(vp.height);
    } else {
      expect(box.width).toBeLessThan(vp.width - 100);
      expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(2); // giữa màn hình
    }
    const noHScroll = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(noHScroll).toBe(true);
  });

  test("dạng Bảng: bấm dòng cũng mở popup", async ({ page }) => {
    await page.goto("/?view=list");
    const row = page.getByTestId("product-row").nth(1);
    const sku = (await row.getAttribute("data-sku"))!;
    await row.getByRole("cell").first().click();
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku);
  });
});

test.describe("T05.4 bảng số lượng theo cửa hàng", () => {
  test("Ghim đầu bảng và cột cửa hàng, TỔNG chỉ xuất hiện ở cuối", async ({ page, isMobile }) => {
    for (const width of isMobile ? [375] : [768, 859, 1280]) {
      await page.setViewportSize({ width, height: isMobile ? 812 : 850 });
      await page.goto("/?xem=so&sp=AK0001");
      const table = page.getByTestId("store-qty-table");
      await expectCenteredHeaders(table);
      await expect(table).toBeVisible();
      await expect(table.locator("thead th")).toHaveText([
        "Cửa hàng",
        "BPH",
        "Về",
        "Thiếu",
        "Bán",
        "Tồn",
        "Trạng thái",
      ]);
      await expect(table.locator("tfoot tr > *")).toHaveCount(7);
      const layout = await table.evaluate((el) => {
        const cells = [...el.querySelectorAll("tbody tr:first-child td")];
        const numbers = cells.slice(1, -1);
        return {
          widths: numbers.map((c) => c.getBoundingClientRect().width),
          right: numbers.every((c) => getComputedStyle(c).textAlign === "right"),
          status: cells.at(-1)!.getBoundingClientRect().width,
          fits: [...el.querySelectorAll("[data-status]")].every(
            (badge) =>
              badge.getBoundingClientRect().right <=
              badge.parentElement!.getBoundingClientRect().right,
          ),
        };
      });
      expect(Math.max(...layout.widths) - Math.min(...layout.widths)).toBeLessThan(1);
      expect(layout.status).toBeGreaterThan(Math.max(...layout.widths));
      expect(layout.right && layout.fits).toBe(true);
      if (isMobile) {
        const next = page.getByRole("button", { name: "Sản phẩm sau" });
        expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const header = table.locator("thead th").first();
      const last = table.getByTestId("store-qty-row").last();
      const total = table.getByTestId("store-qty-total");
      for (const fraction of [0.5, 1]) {
        const expected = await table.evaluate(
          (el, { fraction, isMobile }) => {
            const box = el.parentElement!;
            const card = el.closest<HTMLElement>("[data-testid=product-dialog-card]")!;
            box.scrollIntoView({ block: "end", behavior: "instant" });
            const scroller = isMobile ? card : box;
            scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * fraction;
            box.scrollLeft = box.scrollWidth;
            return {
              nested: box.scrollHeight > box.clientHeight + 1,
              left: box.getBoundingClientRect().left + box.clientLeft,
              top: isMobile
                ? card
                    .querySelector("#product-dialog-title")!
                    .parentElement!.getBoundingClientRect().bottom
                : box.getBoundingClientRect().top + box.clientTop,
            };
          },
          { fraction, isMobile },
        );
        expect(expected.nested).toBe(!isMobile);
        await expect(header).toBeInViewport({ ratio: 0.98 });
        await expect
          .poll(async () => Math.abs((await header.boundingBox())!.y - expected.top))
          .toBeLessThan(2);
        expect(Math.abs((await header.boundingBox())!.x - expected.left)).toBeLessThan(2);
        const firstCell = last.locator("td").first();
        expect(Math.abs((await firstCell.boundingBox())!.x - expected.left)).toBeLessThan(2);
        if (fraction === 0.5) {
          await expect(total).not.toBeInViewport();
        } else {
          await expect(firstCell).toBeInViewport({ ratio: 0.98 });
          await expect(total.locator("th")).toBeInViewport({ ratio: 0.98 });
          const row = (await last.boundingBox())!;
          expect(row.y + row.height).toBeLessThanOrEqual((await total.boundingBox())!.y + 1);
        }
      }
    }
  });

  test("liệt kê mọi cửa hàng đang hoạt động; tổng khớp số trên thẻ (không lọc CH)", async ({
    page,
  }) => {
    const activeStores = await prisma.store.count({ where: { active: true } });
    await page.goto("/?xem=so");
    const card = cards(page).first();
    const sku = (await card.getAttribute("data-sku"))!;
    const cardText = await card.innerText();
    await card.click();
    await expect(page.getByTestId("store-qty-row")).toHaveCount(activeStores);

    const totalCells = await page.getByTestId("store-qty-total").locator("td").allInnerTexts();
    const [ordered, received, shortage] = totalCells.map((t) => t.trim());
    // Thẻ hiển thị "Về/BPH X/Y" và "Còn thiếu N" khi N > 0.
    expect(cardText.replace(/\s+/g, " ")).toContain(`Về/BPH ${received}/${ordered}`);
    if (shortage !== "0") expect(cardText).toContain(`Còn thiếu ${shortage}`);

    // Tổng = cộng các dòng cửa hàng
    const rows = await page
      .getByTestId("store-qty-row")
      .evaluateAll((trs) =>
        trs.map((tr) =>
          [...tr.querySelectorAll("td")].slice(1, 3).map((td) => td.textContent ?? ""),
        ),
      );
    const toInt = (s: string) => Number(s.replace(/\./g, ""));
    expect(rows.reduce((a, r) => a + toInt(r[0]), 0)).toBe(toInt(ordered));
    expect(rows.reduce((a, r) => a + toInt(r[1]), 0)).toBe(toInt(received));
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku);
  });

  test("đang lọc cửa hàng X → dòng X được làm nổi; không lọc → không dòng nào", async ({
    page,
  }) => {
    const store = await prisma.store.findFirstOrThrow({
      where: { active: true },
      orderBy: { code: "asc" },
    });
    await page.goto(`/?xem=so&store=${store.code}&all=1`);
    await cards(page).first().click();
    const hl = page.locator('[data-testid="store-qty-row"][data-highlight="true"]');
    await expect(hl).toHaveCount(1);
    await expect(hl).toHaveAttribute("data-store", store.code);

    await page.goto("/?xem=so");
    await cards(page).first().click();
    await expect(page.getByTestId("store-qty-table")).toBeVisible();
    await expect(page.locator('[data-testid="store-qty-row"][data-highlight="true"]')).toHaveCount(
      0,
    );
  });
});

test("bảng cửa hàng: xếp hai chiều, tìm và lọc, giữ tổng và đặt lại khi sang SP", async ({
  page,
}) => {
  await page.goto("/?xem=so&sp=AK0001");
  const table = page.getByTestId("store-qty-table");
  const rows = table.getByTestId("store-qty-row");
  await expect(rows.first()).toBeVisible();
  const total = await table.getByTestId("store-qty-total").innerText();
  const header = table.getByRole("columnheader", { name: "BPH", exact: true });
  const ordered = () =>
    rows.evaluateAll((rs) => rs.map((r) => Number(r.children[1].textContent?.replace(/\./g, ""))));
  const initial = await ordered();
  const priority = await rows.evaluateAll((rs) =>
    rs.map((r) => Number(r.children[2].textContent) > 0 || Number(r.children[4].textContent) > 0),
  );
  expect(priority).toEqual([...priority].sort((a, b) => Number(b) - Number(a)));
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  await expectCenteredHeaders(table);
  expect(await ordered()).toEqual([...initial].sort((a, b) => a - b));
  await header.getByRole("button").press("Enter");
  await expect(header).toHaveAttribute("aria-sort", "descending");
  expect(await ordered()).toEqual([...initial].sort((a, b) => b - a));
  const search = dialog(page).getByRole("searchbox", { name: "Tìm mã hoặc tên cửa hàng" });
  await search.fill("ch001");
  await search.press("ArrowLeft");
  await search.press("ArrowRight");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-store", "CH001");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", "AK0001");
  await search.fill("cua hang");
  const active = dialog(page).getByRole("button", { name: "Chỉ cửa hàng đã nhận/bán" });
  await active.click();
  await expect(active).toHaveAttribute("aria-pressed", "true");
  const received = await rows.evaluateAll((rs) => rs.map((r) => Number(r.children[2].textContent)));
  expect(received.length).toBeGreaterThan(0);
  expect(received.every((n) => n > 0)).toBe(true);
  await dialog(page).getByRole("button", { name: "Chỉ còn tồn" }).click();
  await expect(table.getByText("Không có cửa hàng phù hợp.")).toBeVisible();
  expect(await table.getByTestId("store-qty-total").innerText()).toBe(total);
  await dialog(page).getByRole("button", { name: "Xóa lọc" }).click();
  await expect(rows).toHaveCount(initial.length);
  await active.click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", "AK0002");
  await expect(active).toHaveAttribute("aria-pressed", "false");
  await expect(header).toHaveAttribute("aria-sort", "none");
});

test("cuộn ngang vẫn thấy mã cửa hàng và trọn cột cuối ở khổ hẹp", async ({ page }) => {
  await page.goto("/?xem=so&sp=AK0001");
  const table = page.getByTestId("store-qty-table");
  await expect(table).toBeVisible();
  for (const width of [320, 375, 414]) {
    await page.setViewportSize({ width, height: 812 });
    const result = await table.evaluate((t) => {
      const wrap = t.parentElement!;
      const cells = t.querySelector("tbody tr")!.children;
      wrap.scrollLeft = 0;
      const start = cells[0].getBoundingClientRect().left;
      wrap.scrollLeft = wrap.scrollWidth;
      const pinned = cells[0].getBoundingClientRect();
      const last = cells[cells.length - 1].getBoundingClientRect();
      return {
        moved: wrap.scrollLeft,
        drift: Math.abs(start - pinned.left),
        gap: last.left - pinned.right,
        overflow: last.right - wrap.getBoundingClientRect().right,
      };
    });
    expect(result.moved).toBeGreaterThan(0);
    expect(result.drift).toBeLessThan(1);
    expect(result.gap).toBeGreaterThanOrEqual(0);
    expect(result.overflow).toBeLessThanOrEqual(0);
  }
});

test.describe("T05.5 ?sp= và đóng popup", () => {
  test("mở link có ?sp= → popup mở sẵn; Esc đóng, giữ nguyên bộ lọc", async ({ page }) => {
    const p = await prisma.product.findFirstOrThrow({
      where: { active: true },
      orderBy: { sku: "asc" },
    });
    await page.goto(`/?q=${p.sku.slice(0, 3)}&sort=price_asc&sp=${p.sku}`);
    // Chờ nội dung hiện hẳn: lúc đang truyền dần (streaming), khung chờ và nội dung ẩn cùng có trong trang.
    await expect(page.getByTestId("product-detail")).toBeVisible();
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", p.sku);
    await expect(dialog(page)).toBeVisible(); // đã hydrate và mở dạng modal
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/sp=/);
    await expect(page).toHaveURL(new RegExp(`q=${p.sku.slice(0, 3)}`));
    await expect(page).toHaveURL(/sort=price_asc/);
  });

  test("bấm thẻ rồi Back → popup đóng, bộ lọc và vị trí cuộn còn", async ({ page }) => {
    await page.goto("/?sort=price_desc&n=48");
    await expect(cards(page)).toHaveCount(48);
    await page.getByTestId("product-grid").locator("> li").nth(40).scrollIntoViewIfNeeded();
    const card = cards(page).nth(40);
    // Playwright có thể cuộn thêm trong click(); lấy mốc ngay trước khi popup mở.
    const scrollAtOpen = await card.evaluateHandle((element) => {
      const position = { y: 0 };
      element.addEventListener(
        "click",
        () => {
          position.y = Math.round(window.scrollY);
        },
        { capture: true, once: true },
      );
      return position;
    });
    await card.click();
    const { y } = await scrollAtOpen.jsonValue();
    await scrollAtOpen.dispose();
    expect(y).toBeGreaterThan(300);
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/sort=price_desc/);
    await expect(page).toHaveURL(/n=48/);
    await expect(cards(page)).toHaveCount(48);
    const y2 = await page.evaluate(() => Math.round(window.scrollY));
    expect(Math.abs(y2 - y)).toBeLessThan(5);
  });

  test("nút ✕ và bấm ngoài đóng popup, giữ bộ lọc", async ({ page, isMobile }) => {
    await page.goto("/?sort=price_asc");
    await cards(page).first().click();
    await page.getByTestId("product-dialog-close").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/sort=price_asc/);
    await expect(page).not.toHaveURL(/sp=/);

    if (!isMobile) {
      await cards(page).first().click();
      await expect(dialog(page)).toBeVisible();
      await page.mouse.click(5, 5); // vùng nền mờ ngoài cửa sổ
      await expect(dialog(page)).toHaveCount(0);
      await expect(page).toHaveURL(/sort=price_asc/);
    }
  });
});

test.describe("T05.6 không tìm thấy", () => {
  test("?sp= không tồn tại → thông báo; đóng được", async ({ page }) => {
    await page.goto("/?sp=KHONG-CO-MA-NAY");
    await expect(page.getByTestId("product-not-found")).toContainText("KHONG-CO-MA-NAY");
    // Khi máy chủ trả kết quả, khung chờ có thể còn trong DOM thêm một nhịp.
    await expect(page.getByTestId("product-dialog-title")).toHaveCount(1);
    await expect(page.getByTestId("product-dialog-title")).toHaveText("Không tìm thấy sản phẩm");
    await page.getByTestId("product-dialog-close").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cards(page).first()).toBeVisible();
  });

  test("SP bị ẩn → cũng báo không tìm thấy", async ({ page }) => {
    const p = await prisma.product.findFirstOrThrow({
      where: { active: true },
      orderBy: { sku: "desc" },
    });
    await prisma.product.update({ where: { id: p.id }, data: { active: false } });
    try {
      await page.goto(`/?sp=${p.sku}`);
      await expect(page.getByTestId("product-not-found")).toBeVisible();
    } finally {
      await prisma.product.update({ where: { id: p.id }, data: { active: true } });
    }
  });
});

test.describe("Mở và đóng popup", () => {
  /** Lỗi trên console / lỗi trang (bỏ cảnh báo "unique key" có sẵn của bộ lọc và ảnh ngoài không tải được khi offline). */
  function collectProblems(page: Page) {
    const problems: string[] = [];
    page.on("console", (m) => {
      const t = m.text();
      const known = /unique "key"|Failed to load resource/.test(t);
      if (/view-transition/i.test(t) || (m.type() === "error" && !known))
        problems.push(`${m.type()}: ${t}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    return problems;
  }

  test("mở và đóng nhẹ cả khung, ảnh không chuyển cảnh riêng", async ({ page }) => {
    const problems = collectProblems(page);
    await page.goto("/");
    await page.evaluate(() => {
      document.addEventListener("transitionrun", (event) => {
        const target = event.target;
        if (
          target instanceof HTMLDialogElement &&
          !event.pseudoElement &&
          event.propertyName === "opacity"
        )
          document.documentElement.setAttribute(
            target.hasAttribute("data-closing") ? "data-fade-out" : "data-fade-in",
            "",
          );
      });
    });
    const card = cards(page).nth(1);
    const sku = await card.getAttribute("data-sku");
    await card.click();
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku!);
    await expect(page.locator("html")).toHaveAttribute("data-fade-in", "");
    await expect(page.getByTestId("gallery-main")).toHaveCSS("view-transition-name", "none");
    await page.getByTestId("product-dialog-close").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-fade-out", "");
    await expect(card).toBeInViewport();
    expect(problems).toEqual([]);
  });

  test("Ctrl/Cmd + bấm thẻ → mở tab mới, trang hiện tại không mở popup", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    const card = cards(page).nth(1);
    const sku = (await card.getAttribute("data-sku"))!;
    const [tab] = await Promise.all([
      context.waitForEvent("page"),
      card.click({ modifiers: ["ControlOrMeta"] }),
    ]);
    await tab.waitForURL(new RegExp(`sp=${sku}`));
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/sp=/);
    await tab.close();
  });

  test("lướt sang SP chưa có thẻ trên trang rồi đóng → đóng bình thường, không lỗi", async ({
    page,
  }) => {
    const problems = collectProblems(page);
    await page.goto("/");
    await expect(cards(page)).toHaveCount(24);
    const last = cards(page).nth(23);
    const sku = (await last.getAttribute("data-sku"))!;
    await last.click();
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku);
    await page.getByRole("button", { name: "Sản phẩm sau" }).click();
    const detail = page.getByTestId("product-detail");
    await expect(detail).not.toHaveAttribute("data-sku", sku);
    const nextSku = (await detail.getAttribute("data-sku"))!;
    await expect(page.locator(`[data-testid="product-card"][data-sku="${nextSku}"]`)).toHaveCount(
      0,
    );
    await page.getByTestId("product-dialog-close").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(problems.filter((p) => /view-transition/i.test(p))).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("yêu cầu tải popup treo: trang vẫn dùng được", async ({ page }) => {
    await page.goto("/");
    await expect(cards(page).first()).toBeVisible();
    // Giữ yêu cầu RSC của lần bấm thẻ không trả lời → popup không hiện trong hạn chờ.
    await page.route(/[?&]_rsc=/, () => {});
    const pending = page.waitForRequest(/[?&]_rsc=/);
    await cards(page).nth(1).click();
    await pending;
    // Không đóng băng: ô tìm kiếm của thanh cửa hàng vẫn gõ được.
    const search = page.getByTestId("store-bar").getByRole("searchbox");
    await search.fill("AK");
    await expect(search).toHaveValue("AK");
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("yêu cầu tải popup bị hủy: popup vẫn mở (tải lại cả trang)", async ({ page }) => {
    await page.goto("/");
    await expect(cards(page).first()).toBeVisible();
    // RSC bị hủy → Next.js tự chuyển sang điều hướng thường (tải lại cả trang có ?sp=).
    await page.route(/[?&]_rsc=/, (route) => route.abort());
    const card = cards(page).nth(1);
    const sku = (await card.getAttribute("data-sku"))!;
    await card.click();
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test.describe("giảm chuyển động", () => {
    test.use({ reducedMotion: "reduce" });

    test("giảm chuyển động: bấm thẻ mở popup ngay, không có hiệu ứng", async ({ page }) => {
      await page.goto("/");
      const card = cards(page).nth(1);
      const sku = (await card.getAttribute("data-sku"))!;
      await card.click();
      await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", sku);
      await expect(dialog(page)).toBeVisible();
      await expect(dialog(page)).toHaveCSS("transition-duration", "0s");
      await page.getByTestId("product-dialog-close").click();
      await expect(dialog(page)).toHaveCount(0);
    });
  });
});

// Bộ ảnh nhiều ảnh: dựng tạm trên các SP đã seed (mỗi project một cặp SP riêng), trả lại sau.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const IMG = (sku: string, n: number) => `https://img.test.invalid/${sku}-${n}.png`;

test.describe("popup SP nhiều ảnh", () => {
  test.describe.configure({ mode: "serial" });
  let skus: string[] = [];
  let saved: { sku: string; imageUrl: string | null; thumbUrl: string | null }[] = [];

  test.beforeAll(async ({ browser }, workerInfo) => {
    const base = workerInfo.project.name === "mobile" ? 10 : 14;
    const page = await browser.newPage();
    await page.goto(new URL("/", workerInfo.project.use.baseURL ?? "http://localhost:3100").href);
    skus = [];
    for (const i of [base, base + 1])
      skus.push((await page.getByTestId("product-card").nth(i).getAttribute("data-sku"))!);
    await page.close();
    saved = await prisma.product.findMany({
      where: { sku: { in: skus } },
      select: { sku: true, imageUrl: true, thumbUrl: true },
    });
  });
  test.afterAll(async () => {
    for (const s of saved)
      await prisma.product.update({
        where: { sku: s.sku },
        data: { imageUrl: s.imageUrl, thumbUrl: s.thumbUrl },
      });
    await prisma.productExtraImage.deleteMany({ where: { product: { sku: { in: skus } } } });
  });

  /** SP `sku` có `count` ảnh (ô 1 = ảnh chính, các ô sau = ảnh phụ). */
  async function setImages(sku: string, count: number) {
    const p = await prisma.product.findUniqueOrThrow({ where: { sku } });
    await prisma.productExtraImage.deleteMany({ where: { productId: p.id } });
    await prisma.product.update({
      where: { sku },
      data: count
        ? { imageUrl: IMG(sku, 1), thumbUrl: IMG(sku, 1) }
        : { imageUrl: null, thumbUrl: null },
    });
    for (let n = 2; n <= count; n++)
      await prisma.productExtraImage.create({
        data: { productId: p.id, position: n, imageUrl: IMG(sku, n), thumbUrl: IMG(sku, n) },
      });
  }

  test.beforeEach(async ({ page }) => {
    await page.route("https://img.test.invalid/**", (route) =>
      route.fulfill({ contentType: "image/png", body: PNG }),
    );
  });

  const thumbs = (page: Page) => page.getByTestId("gallery-thumbs");
  const big = (page: Page) =>
    page.getByTestId("product-detail").locator("[data-testid=gallery-main] img");

  test("SP 3 ảnh: dải ảnh nhỏ có đúng 3 nút, bấm nút 3 đổi ảnh lớn và ảnh phóng to", async ({
    page,
  }) => {
    await setImages(skus[0], 3);
    await page.goto(`/?sp=${skus[0]}`);
    await expect(thumbs(page).getByRole("button")).toHaveCount(3);
    await expect(big(page)).toHaveAttribute("src", IMG(skus[0], 1));
    await thumbs(page).getByRole("button").nth(2).click();
    await expect(big(page)).toHaveAttribute("src", IMG(skus[0], 3));
    await expect(thumbs(page).getByRole("button").nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("image-zoom")).toHaveCount(0); // bấm dải ảnh không mở phóng to
  });

  test("SP 1 ảnh: không có dải ảnh nhỏ", async ({ page }) => {
    await setImages(skus[0], 1);
    await page.goto(`/?sp=${skus[0]}`);
    await expect(big(page)).toHaveAttribute("src", IMG(skus[0], 1));
    await expect(thumbs(page)).toHaveCount(0);
  });

  test("chuyển SP bằng → khi đang ở ảnh 3: SP mới mở ở ảnh 1", async ({ page }) => {
    await setImages(skus[0], 3);
    await setImages(skus[1], 2);
    await page.goto(`/?sp=${skus[0]}`);
    await expect(page.getByRole("button", { name: "Sản phẩm sau" })).toBeVisible();
    await thumbs(page).getByRole("button").nth(2).click();
    await expect(big(page)).toHaveAttribute("src", IMG(skus[0], 3));
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", skus[1]);
    await expect(big(page)).toHaveAttribute("src", IMG(skus[1], 1));
    await expect(thumbs(page).getByRole("button")).toHaveCount(2);
    await expect(thumbs(page).getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
    // SP mới chỉ có 1 ảnh → không còn dải ảnh nhỏ
    await setImages(skus[1], 1);
    await page.goto(`/?sp=${skus[0]}`);
    await expect(page.getByRole("button", { name: "Sản phẩm sau" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", skus[1]);
    await expect(thumbs(page)).toHaveCount(0);
  });

  test("vuốt trên dải ảnh nhỏ không chuyển SP", async ({ page, isMobile }) => {
    test.skip(!isMobile, "vuốt cảm ứng chỉ kiểm trên điện thoại");
    await setImages(skus[0], 5);
    await page.goto(`/?sp=${skus[0]}`);
    await expect(thumbs(page)).toBeVisible();
    // Chờ popup trượt vào xong để tọa độ chạm không trôi ra ngoài dải ảnh.
    await thumbs(page).click({ trial: true });
    const box = (await thumbs(page).boundingBox())!;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const pt = (x: number) => [{ x, y }];
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: pt(box.x + box.width - 10),
    });
    for (let i = 1; i <= 10; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: pt(box.x + box.width - 10 - i * 30),
      });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(new RegExp(`sp=${skus[0]}`));
    await expect(page.getByTestId("product-detail")).toHaveAttribute("data-sku", skus[0]);
    const noHScroll = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(noHScroll).toBe(true);
  });
});
