"use client";

import { LayoutGrid, List } from "lucide-react";
import Link from "next/link";
import { useCatalogNav } from "./catalog-nav";
import { cn } from "@/lib/utils";
import { CoachHint } from "./coach-hints";

/** Nút chuyển Lưới/Bảng, đặt ngang dòng tiêu đề "Tất cả sản phẩm". */
export function ViewToggle() {
  const { state: params, go, hrefFor } = useCatalogNav();
  return (
    <div
      role="group"
      aria-label="Kiểu hiển thị"
      className="border-line inline-flex shrink-0 rounded-full border bg-white p-0.5 text-sm font-medium lg:relative"
    >
      {(
        [
          ["grid", "Lưới", LayoutGrid],
          ["list", "Bảng", List],
        ] as const
      ).map(([view, label, Icon]) => (
        <Link
          key={view}
          href={hrefFor({ ...params, view })}
          onNavigate={(event) => {
            event.preventDefault();
            go({ view });
          }}
          scroll={false}
          replace
          aria-current={params.view === view ? "true" : undefined}
          className={cn(
            "press inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5",
            params.view === view ? "bg-brand text-white" : "text-ink-muted hover:text-ink",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </Link>
      ))}
      <CoachHint
        id="view"
        title="Xem dạng bảng"
        enabled={params.view === "grid" && !params.photo}
        arrow="right"
        className="top-full left-0 mt-2.5 lg:right-0 lg:left-auto"
      >
        Bấm Bảng để xem nhiều số cùng lúc trên một màn hình.
      </CoachHint>
    </div>
  );
}
