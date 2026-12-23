"use client";

import { ChartColumn, Image as ImageIcon } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { useCatalogNav } from "./catalog-nav";
import { dismissHint, HINT_BUBBLE, useCoachHint } from "./coach-hints";

export function PhotoSwitch() {
  const { state, go } = useCatalogNav();
  const on = !state.photo;
  const root = useRef<HTMLDivElement>(null);
  const hint = useCoachHint("photo", root);

  return (
    <div ref={root} className="group flex shrink-0 items-center gap-2 lg:relative">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Số liệu"
        data-testid="photo-switch"
        onClick={() => {
          dismissHint("photo");
          go({ photo: on });
        }}
        className="focus-visible:outline-brand flex h-11 shrink-0 items-center gap-2 rounded-full text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span
          className={cn(
            "relative h-8 w-14 rounded-full border transition-colors",
            on ? "bg-gold border-gold-dark" : "bg-gold-soft border-line",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute top-0.5 left-0.5 flex size-6 items-center justify-center rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none",
              on ? "text-gold-dark translate-x-6" : "text-ink-muted",
            )}
          >
            {on ? <ChartColumn className="size-3.5" /> : <ImageIcon className="size-3.5" />}
          </span>
        </span>
        Số liệu
      </button>
      <div
        role="tooltip"
        data-testid="photo-hint"
        className={cn(
          HINT_BUBBLE,
          "top-full left-0 mt-2.5",
          "before:border-gold before:absolute before:-top-1.5 before:left-5 before:size-3 before:rotate-45 before:border-t before:border-l before:bg-white",
          hint ? "block" : "hidden md:group-hover:block md:group-has-[:focus-visible]:block",
        )}
      >
        <b className="text-navy font-semibold">Số liệu</b>
        <br />
        {on ? "Tắt để ẩn" : "Bật để xem"} số BPH, về, {state.showSales !== false && "bán, "}tồn.
      </div>
    </div>
  );
}
