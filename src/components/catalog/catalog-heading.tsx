"use client";

import { sameRegion } from "@/lib/region";
import { useCatalogNav } from "./catalog-nav";
import { PhotoSwitch } from "./photo-switch";
import type { StoreOption } from "./store-bar";
import { ViewToggle } from "./view-toggle";

export function AllocationSwitch() {
  const { state, go } = useCatalogNav();
  return (
    <button
      type="button"
      role="switch"
      data-testid="all-switch"
      aria-checked={!state.all}
      onClick={() => go({ all: !state.all })}
      className="group focus-visible:outline-brand flex min-h-11 shrink-0 items-center gap-2 rounded-full text-sm font-medium"
    >
      <span
        aria-hidden
        className="bg-line group-aria-checked:bg-brand h-6 w-11 rounded-full p-0.5 transition-colors"
      >
        <span className="block size-5 rounded-full bg-white shadow transition-transform group-aria-checked:translate-x-5" />
      </span>
      Chỉ hiện các mã được phân hàng
    </button>
  );
}

export function CatalogHeading({ stores }: { stores: StoreOption[] }) {
  const { state } = useCatalogNav();
  const store = state.store?.toLowerCase();
  const scoped = stores.some(
    (s) => s.code.toLowerCase() === store || sameRegion(s.region, state.kv),
  );

  return (
    <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
      <h2
        id="sp-heading"
        aria-live="polite"
        className="font-display text-navy text-xl font-semibold"
      >
        Tất cả sản phẩm
        <span className="text-ink-muted font-sans text-sm font-medium">
          {" · "}
          {state.photo ? "Hình ảnh" : "Số liệu"}
          {" · "}
          {state.view === "list" ? "Bảng" : "Lưới"}
          {scoped && (state.all ? " · Tất cả mã" : " · Chỉ mã được phân hàng")}
        </span>
      </h2>
      <div className="relative min-w-0 lg:shrink-0">
        <div
          data-testid="catalog-controls"
          className="flex items-center gap-3 overflow-x-auto py-1 whitespace-nowrap lg:gap-4 lg:overflow-visible"
        >
          <PhotoSwitch />
          <ViewToggle />
          {scoped && <AllocationSwitch />}
        </div>
      </div>
    </div>
  );
}
