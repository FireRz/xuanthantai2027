import type { CSSProperties } from "react";

/** Hằng số + quy tắc chuyển động khi lướt SP trong popup (kiểu album ảnh). */

/** Vuốt ngang quá ngưỡng này (px) khi thả tay thì chuyển SP. */
export const SWIPE_PX = 60;
/** Vuốt nhanh (px/ms) thì chuyển dù chưa tới ngưỡng. */
export const FLICK_SPEED = 0.5;
/** Di chuyển tối thiểu (px) trước khi quyết định vuốt ngang hay cuộn dọc. */
export const SLOP = 10;

/** Chỉnh chuyển động của album tại đây. Bộ hẹn giờ dự phòng dùng cùng mốc với CSS. */
export const EXIT_MS = 150;
export const ENTER_MS = 290;
export const EDGE_MS = 200;
export const SWIPE_STYLE: CSSProperties & Record<`--${string}`, string> = {
  "--swipe-exit": `${EXIT_MS}ms`,
  "--swipe-enter": `${ENTER_MS}ms`,
  "--swipe-return": `${EDGE_MS}ms`,
  "--swipe-distance": "32px",
  "--swipe-edge": "14px",
  "--swipe-ease": "cubic-bezier(0.25, 0.8, 0.25, 1)",
};

export type SwipeDecision = "next" | "prev" | "cancel" | "edge-next" | "edge-prev";

/**
 * Thả tay sau khi vuốt ngang: chuyển SP, hủy (kéo về chỗ cũ) hay báo hết SP phía đó.
 * Vuốt trái (dx < 0) = SP sau. `released` = false khi bị hủy (pointercancel) → luôn hủy.
 */
export function swipeDecision(input: {
  dx: number;
  dtMs: number;
  released: boolean;
  hasPrev: boolean;
  hasNext: boolean;
}): SwipeDecision {
  const { dx, dtMs, released, hasPrev, hasNext } = input;
  const dist = Math.abs(dx);
  const fast = dist / Math.max(dtMs, 1) > FLICK_SPEED;
  if (!released || !(dist > SWIPE_PX || (fast && dist > SLOP * 2))) return "cancel";
  if (dx < 0) return hasNext ? "next" : "edge-next";
  return hasPrev ? "prev" : "edge-prev";
}

/** Người dùng chọn giảm chuyển động (máy chủ chưa biết → coi như có, không chạy hiệu ứng). */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
