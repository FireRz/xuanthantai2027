"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductNeighbors } from "@/server/services/product-neighbors";
import { CoachHint } from "./coach-hints";
import { ProductImage } from "./product-image";
import { prefersReducedMotion, SLOP, swipeDecision } from "./swipe-motion";

export type Dir = "prev" | "next";

/** Giai đoạn hiệu ứng lướt: (chờ dữ liệu) → trượt ra và vào đồng thời; `edge` = báo hết SP. */
export type SwipeMotion = { phase: "idle" | "wait" | "enter" | "edge"; dir: Dir };

const Ctx = createContext<{ neighbors: ProductNeighbors | null; go: (dir: Dir) => void } | null>(
  null,
);

const zoomOpen = () => document.querySelector("[data-testid=image-zoom][open]") !== null;

/** Giá trị `data-motion` (CSS ở globals.css chạy hiệu ứng theo nó); đứng yên → không có. */
function motionAttr({ phase, dir }: SwipeMotion) {
  if (phase === "idle") return undefined;
  return `${phase}-${dir}`;
}

/** Cung cấp SP trước/sau + hàm chuyển cho nút hai bên popup và mũi tên cạnh số thứ tự. */
export function NeighborProvider({
  neighbors,
  go,
  children,
}: {
  neighbors: ProductNeighbors | null;
  go: (dir: Dir) => void;
  children: React.ReactNode;
}) {
  return <Ctx.Provider value={{ neighbors, go }}>{children}</Ctx.Provider>;
}

/**
 * Vùng vuốt sang SP trước/sau trong popup (cả chế độ đầy đủ lẫn chế độ hình): phím ←/→,
 * vuốt ngang trên ảnh/khối thông tin (`data-swipe-area`). Việc tải và đổi SP do ProductViewer lo.
 * Kiểu album: kéo tay thì nội dung đi theo ngón tay, ảnh SP kế bên ló ra sát mép (`swipe-peek`);
 * hiệu ứng trượt ra/vào/báo hết chạy theo `motion` (ProductViewer sở hữu), xong thì báo `onMotionEnd`.
 * Bỏ qua khi lớp phóng to ảnh đang mở; vuốt bắt đầu trên bảng SL theo cửa hàng là cuộn bảng.
 */
export function ProductSwipe({
  contentKey,
  previous,
  motion,
  onMotionEnd,
  photo = false,
  children,
}: {
  /** Đổi khi sang SP khác → gắn lại nội dung để chạy hiệu ứng trượt vào. */
  contentKey: string;
  previous?: { key: string; body: React.ReactNode };
  motion: SwipeMotion;
  onMotionEnd: () => void;
  /** Chế độ Chỉ xem hình: ảnh trong popup không giới hạn 30vh trên điện thoại → lớp ló ra cũng vậy. */
  photo?: boolean;
  children: React.ReactNode;
}) {
  const ctx = useContext(Ctx);
  const neighbors = ctx?.neighbors ?? null;
  const go = (d: Dir) => ctx?.go(d);
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    t: number;
    axis: "x" | "y" | null;
  } | null>(null);
  const suppressClick = useRef(false);
  /** Đang kéo tay về phía nào (để hiện lớp ló ra đúng phía). */
  const [dragDir, setDragDir] = useState<Dir | null>(null);

  // Đổi hướng ngay khi lớp cũ chưa biến mất có thể dùng lại chính phần tử đã kéo.
  useLayoutEffect(() => {
    setOffset(0, false);
  }, [contentKey]);

  const prev = neighbors?.prev ?? null;
  const next = neighbors?.next ?? null;

  // Phím ←/→ khi popup mở (lớp phóng to ảnh không mở).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (zoomOpen() || e.target instanceof HTMLInputElement) return;
      // Đang đứng ở bảng SL theo cửa hàng (cuộn ngang được) → để phím cuộn bảng.
      const t = e.target;
      if (
        t instanceof Element &&
        (t.closest("[data-testid=store-qty-table]") ||
          t.querySelector(":scope > [data-testid=store-qty-table]"))
      )
        return;
      e.preventDefault();
      go(e.key === "ArrowRight" ? "next" : "prev");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Tải trước ảnh SP kế bên để ảnh hiện ngay khi chuyển.
  const prevImage = neighbors?.prevImage ?? null;
  const nextImage = neighbors?.nextImage ?? null;
  useEffect(() => {
    for (const src of [prevImage, nextImage]) if (src) new Image().src = src;
  }, [prevImage, nextImage]);

  /** Dịch nội dung theo ngón tay; `spring` = trả về nhẹ dần (hủy vuốt). */
  function setOffset(dx: number, spring: boolean) {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = spring ? "transform var(--swipe-return) var(--swipe-ease)" : "";
    el.style.setProperty("--drag-x", `${dx}px`);
    el.style.transform = dx ? "translateX(var(--drag-x))" : "";
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    // Chuột: dùng nút mũi tên/phím (kéo chuột dễ nhầm với bôi chọn chữ).
    if (!neighbors || e.pointerType === "mouse" || !e.isPrimary) return;
    const t = e.target as HTMLElement;
    if (!t.closest("[data-swipe-area]")) return;
    if (
      t.closest(
        "[data-testid=store-qty-table], [data-testid=image-zoom], [data-testid=gallery-thumbs]",
      ) ||
      zoomOpen()
    )
      return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, axis: null };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.axis === null) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // Dọc nhiều hơn ngang → coi là cuộn, để trình duyệt xử lý.
      d.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
      if (d.axis === "y") {
        drag.current = null;
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    // Phía không có SP: kéo nặng tay (chỉ một phần ba quãng đường), không có gì ló ra.
    const blocked = (dx < 0 && !next) || (dx > 0 && !prev);
    setDragDir(blocked || !dx ? null : dx < 0 ? "next" : "prev");
    setOffset(blocked ? dx / 3 : dx, false);
  }

  function onPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.axis !== "x") return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 300);
    const decision = swipeDecision({
      dx: e.clientX - d.x,
      dtMs: e.timeStamp - d.t,
      released: e.type === "pointerup",
      hasPrev: !!prev,
      hasNext: !!next,
    });
    if (decision === "next" || decision === "prev") {
      // Trượt ra tiếp từ chỗ ngón tay (không kéo về giữa trước); giảm chuyển động thì về chỗ ngay.
      setDragDir(null);
      if (prefersReducedMotion()) setOffset(0, false);
      go(decision);
    } else {
      // Hủy / hết SP phía đó: trở về chỗ cũ.
      setDragDir(null);
      setOffset(0, !prefersReducedMotion());
    }
  }

  // Lớp ló ra: lúc kéo tay, và lúc chờ dữ liệu (giữ nguyên SP cũ).
  const peekDir = motion.phase === "wait" ? motion.dir : motion.phase === "idle" ? dragDir : null;
  const peekImage = peekDir === "next" ? nextImage : prevImage;

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={(e) => {
        // Vừa vuốt xong: không coi là bấm ảnh (mở phóng to).
        if (!suppressClick.current) return;
        suppressClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      className="relative overflow-x-clip md:flex md:min-h-0 md:flex-1 md:flex-col"
    >
      {/* Giữ nguyên nút DOM cũ để không mất vị trí kéo, ảnh đang xem hay vị trí cuộn. */}
      {previous && (
        <div
          key={previous.key}
          inert
          aria-hidden
          data-outgoing={motion.dir}
          className="absolute inset-0 overflow-hidden md:flex md:flex-col"
        >
          {previous.body}
        </div>
      )}
      <div
        key={contentKey}
        ref={trackRef}
        data-testid="swipe-content"
        data-motion={motionAttr(motion)}
        onAnimationEnd={(e) => {
          // Chỉ hiệu ứng của chính khung lướt (bỏ qua hiệu ứng của ảnh/khối con).
          if (e.target === e.currentTarget) onMotionEnd();
        }}
        className="relative md:flex md:min-h-0 md:flex-1 md:flex-col"
      >
        {children}
        {peekDir && (
          <div
            aria-hidden
            data-testid="swipe-peek"
            data-dir={peekDir}
            className={
              peekDir === "next"
                ? "absolute inset-y-0 left-full w-full p-4 md:px-6 md:py-5"
                : "absolute inset-y-0 right-full w-full p-4 md:px-6 md:py-5"
            }
          >
            <ProductImage
              thumbUrl={peekImage}
              alt=""
              priority
              className={cn(
                "border-line aspect-square w-full rounded-xl border md:w-[300px] md:max-w-none",
                // Giống ảnh thật trong popup: điện thoại giới hạn 30vh, trừ chế độ hình và SP chưa có ảnh
                // (ImageZoom không có ảnh thì không bọc khung nên không áp giới hạn).
                !photo && peekImage && "max-w-[30vh]",
              )}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Nút tròn Sản phẩm trước/sau — máy tính: nằm hai bên NGOÀI khung popup (không che ảnh).
 * Phía không có SP vẫn giữ chỗ (ô trống) để khung popup luôn đứng giữa.
 */
export function SideNavButton({ dir }: { dir: Dir }) {
  const ctx = useContext(Ctx);
  const target = dir === "next" ? ctx?.neighbors?.next : ctx?.neighbors?.prev;
  if (!ctx || !target) return <span aria-hidden className="size-12 shrink-0 max-md:hidden" />;
  const Icon = dir === "next" ? ChevronRight : ChevronLeft;
  return (
    <button
      type="button"
      aria-label={dir === "next" ? "Sản phẩm sau" : "Sản phẩm trước"}
      onClick={() => ctx.go(dir)}
      className="press text-ink focus-visible:outline-gold flex size-12 shrink-0 items-center justify-center rounded-full bg-white/90 shadow-lg hover:scale-105 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 max-md:hidden"
    >
      <Icon className="size-7" aria-hidden />
    </button>
  );
}

const miniButton =
  "press text-ink-muted hover:bg-gold-soft hover:text-ink flex size-11 items-center justify-center rounded-full disabled:opacity-30 md:hidden";

/**
 * Dòng "‹ {vị trí} / {tổng} ›" cạnh mã SP; mũi tên chỉ hiện trên điện thoại (máy tính đã có nút hai bên).
 * SP không thuộc danh sách đang lọc thì không hiện.
 */
export function NeighborPosition({
  outgoingNeighbors,
}: {
  outgoingNeighbors?: ProductNeighbors | null;
}) {
  const ctx = useContext(Ctx);
  const n = outgoingNeighbors === undefined ? ctx?.neighbors : outgoingNeighbors;
  if (!ctx || !n) return null;
  return (
    <span className="relative -my-2 flex shrink-0 items-center">
      <CoachHint
        id="popup"
        title="Xem sản phẩm khác"
        arrow="right"
        className="top-full right-0 mt-1"
      >
        <span className="md:hidden">Vuốt ngang trên ảnh để sang sản phẩm trước, sau.</span>
        <span className="max-md:hidden">
          Dùng phím ← → hoặc hai nút bên cạnh để sang sản phẩm trước, sau.
        </span>
      </CoachHint>
      {n.prev && (
        <button
          type="button"
          aria-label="Sản phẩm trước"
          onClick={() => ctx.go("prev")}
          className={miniButton}
        >
          <ChevronLeft className="size-5" aria-hidden />
        </button>
      )}
      <span
        data-testid={outgoingNeighbors === undefined ? "product-position" : undefined}
        className="text-ink-muted text-sm tabular-nums"
      >
        {formatInt(n.position)} / {formatInt(n.total)}
      </span>
      {n.next && (
        <button
          type="button"
          aria-label="Sản phẩm sau"
          onClick={() => ctx.go("next")}
          className={miniButton}
        >
          <ChevronRight className="size-5" aria-hidden />
        </button>
      )}
    </span>
  );
}
