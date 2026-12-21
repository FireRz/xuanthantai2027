import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EDGE_MS,
  ENTER_MS,
  EXIT_MS,
  SWIPE_STYLE,
  swipeDecision,
} from "@/components/catalog/swipe-motion";

it("trượt vào, báo hết và hủy vuốt dùng chung đường cong không vượt đích", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(SWIPE_STYLE["--swipe-exit"]).toBe(`${EXIT_MS}ms`);
  expect(SWIPE_STYLE["--swipe-enter"]).toBe(`${ENTER_MS}ms`);
  expect(SWIPE_STYLE["--swipe-return"]).toBe(`${EDGE_MS}ms`);
  expect(SWIPE_STYLE["--swipe-ease"]).toBe("cubic-bezier(0.25, 0.8, 0.25, 1)");
  expect(css).toContain("swipe-exit var(--swipe-exit) var(--swipe-ease)");
  expect(css).toContain("swipe-enter var(--swipe-enter) var(--swipe-ease)");
  expect(css).toContain("swipe-edge var(--swipe-return) var(--swipe-ease)");
});

describe("swipeDecision — quyết định khi thả tay vuốt trong popup", () => {
  const base = { dtMs: 300, released: true, hasPrev: true, hasNext: true };

  it("quá ngưỡng: vuốt trái = SP sau, vuốt phải = SP trước", () => {
    expect(swipeDecision({ ...base, dx: -61 })).toBe("next");
    expect(swipeDecision({ ...base, dx: 61 })).toBe("prev");
  });

  it("dưới ngưỡng và chậm → hủy", () => {
    expect(swipeDecision({ ...base, dx: -40 })).toBe("cancel");
  });

  it("vuốt nhanh > 0.5 px/ms và > 2×SLOP → chuyển; nhanh nhưng quá ngắn → hủy", () => {
    expect(swipeDecision({ ...base, dx: -25, dtMs: 40 })).toBe("next");
    expect(swipeDecision({ ...base, dx: -15, dtMs: 10 })).toBe("cancel");
  });

  it("phía đó không có SP → báo hết (edge-*)", () => {
    expect(swipeDecision({ ...base, dx: -80, hasNext: false })).toBe("edge-next");
    expect(swipeDecision({ ...base, dx: 80, hasPrev: false })).toBe("edge-prev");
  });

  it("pointercancel (không phải thả tay) → hủy dù đã quá ngưỡng", () => {
    expect(swipeDecision({ ...base, dx: -80, released: false })).toBe("cancel");
  });
});
