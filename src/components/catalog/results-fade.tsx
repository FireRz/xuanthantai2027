"use client";

import { useCatalogNav } from "./catalog-nav";

/** Làm mờ kết quả cũ trong lúc đang tải kết quả mới. */
export function ResultsFade({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { pending } = useCatalogNav();
  return (
    <div
      id="ket-qua"
      aria-busy={pending}
      className={`${className} transition-[opacity,filter] duration-200 motion-reduce:transition-none ${
        pending ? "pointer-events-none opacity-40 blur-[1px]" : ""
      }`}
    >
      {children}
    </div>
  );
}
