"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { FormMessage } from "@/components/admin/form-controls";
import { ProductImage } from "@/components/catalog/product-image";
import { Button } from "@/components/ui/button";
import { isAcceptedImage } from "@/lib/image-resize";
import { resizeAndUpload } from "@/lib/image-upload";
import { attachImageAction, removeExtraImageAction } from "./actions";

/**
 * Đổi ảnh một SP trong form sửa: thu nhỏ trên trình duyệt → tải thẳng lên Blob →
 * server gắn ảnh mới và xóa ảnh cũ (ADR-008 P3).
 */
export function ImageUploader({
  productId,
  sku,
  thumbUrl,
  extras,
}: {
  productId: string;
  sku: string;
  thumbUrl: string | null;
  extras: { position: number; thumbUrl: string }[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setDone(false);
    if (!isAcceptedImage(file)) {
      setError("Chỉ nhận ảnh JPG, PNG hoặc WEBP.");
      return;
    }
    setBusy(true);
    try {
      const up = await resizeAndUpload(file, sku);
      const r = await attachImageAction(productId, up.imageUrl, up.thumbUrl);
      if (!r.ok) throw new Error(r.error);
      setDone(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải ảnh thất bại");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (removing === null) return;
    setRemoveBusy(true);
    setError(null);
    try {
      const r = await removeExtraImageAction(productId, removing);
      if (!r.ok) setError(r.error);
      else router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xóa ảnh thất bại");
    } finally {
      setRemoveBusy(false);
      setRemoving(null);
    }
  }

  return (
    <section aria-label="Ảnh sản phẩm" className="max-w-2xl space-y-3">
      <h2 className="text-base font-semibold">Ảnh sản phẩm</h2>
      <div className="flex items-center gap-4">
        <ProductImage thumbUrl={thumbUrl} alt={sku} className="h-28 w-28 rounded-md border" />
        <div className="space-y-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={onPick}
            className="sr-only"
            aria-label="Chọn ảnh mới"
            data-testid="image-input"
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? "Đang tải ảnh…" : thumbUrl ? "Đổi ảnh" : "Tải ảnh lên"}
          </Button>
          <p className="text-xs text-neutral-500">
            JPG, PNG hoặc WEBP. Ảnh chính của sản phẩm; ảnh mới thay ảnh cũ. Tự thu nhỏ trước khi
            tải.
          </p>
        </div>
      </div>
      {extras.length > 0 ? (
        <ul data-testid="extra-images" className="flex flex-wrap gap-3">
          {extras.map((e) => (
            <li key={e.position} className="space-y-1 text-center text-xs">
              <ProductImage
                thumbUrl={e.thumbUrl}
                alt={`${sku} ảnh ${e.position}`}
                className="h-20 w-20 rounded-md border"
              />
              <p>Ảnh {e.position}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Xóa ảnh ${e.position}`}
                onClick={() => setRemoving(e.position)}
              >
                Xóa
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-neutral-500">
          Ảnh phụ: tải ở trang Tải ảnh với tên MÃ_2.jpg … MÃ_5.jpg
        </p>
      )}
      <ConfirmDialog
        open={removing !== null}
        title={`Xóa ảnh ${removing ?? ""}?`}
        confirmLabel="Xóa ảnh"
        danger
        pending={removeBusy}
        onConfirm={() => void confirmRemove()}
        onCancel={() => setRemoving(null)}
      >
        Ảnh phụ này bị xóa khỏi sản phẩm và không khôi phục được.
      </ConfirmDialog>
      {error && <FormMessage kind="error">{error}</FormMessage>}
      {done && <FormMessage kind="success">Đã cập nhật ảnh.</FormMessage>}
    </section>
  );
}
