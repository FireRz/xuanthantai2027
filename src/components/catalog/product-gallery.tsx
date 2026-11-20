"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ProductDetail } from "@/server/services/product-detail";
import { HERO } from "./hero-transition";
import { ImageZoom } from "./image-zoom";
import { ProductImage } from "./product-image";

/**
 * Ảnh lớn của popup SP + dải ảnh nhỏ để chọn khi SP có từ 2 ảnh (ô trống không bao giờ hiện).
 * Gọi với `key={sku}` để sang SP khác thì quay về ảnh 1.
 * Dải ảnh nằm NGOÀI `ImageZoom` nên bấm nó không mở lớp phóng to.
 */
export function ProductGallery({
  images,
  alt,
  photo,
}: {
  images: ProductDetail["gallery"];
  alt: string;
  photo: boolean;
}) {
  const [index, setIndex] = useState(0);
  const current = images[Math.min(index, images.length - 1)]?.imageUrl ?? null;
  return (
    <div className="min-w-0">
      {/* Điện thoại: ảnh tối đa 30% chiều cao màn hình để số liệu hiện ngay màn đầu; chế độ hình thì ảnh là nội dung chính nên không giới hạn. */}
      <ImageZoom src={current} alt={alt} className={cn("md:max-w-none", !photo && "max-w-[30vh]")}>
        {/* Đích / nguồn của ảnh thẻ bay vào-ra popup (View Transitions). */}
        <div data-hero style={{ viewTransitionName: HERO }}>
          <ProductImage
            thumbUrl={current}
            alt={alt}
            priority
            className="border-line aspect-square w-full rounded-xl border"
          />
        </div>
      </ImageZoom>
      {images.length > 1 && (
        <div data-testid="gallery-thumbs" className="mt-2 flex gap-2 overflow-x-auto">
          {images.map((img, i) => (
            <button
              key={img.imageUrl}
              type="button"
              aria-label={`Ảnh ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={cn(
                "size-11 shrink-0 overflow-hidden rounded-md border-2 bg-white",
                i === index ? "border-brand" : "border-line",
              )}
            >
              <ProductImage thumbUrl={img.thumbUrl} alt="" className="size-full" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
