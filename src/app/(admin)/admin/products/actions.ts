"use server";

import { z } from "zod";
import { MAX_IMAGES } from "@/lib/image-batch";
import { createProduct, setProductsActive, updateProduct } from "@/server/services/product";
import { findProductsBySkus, summarizeProductsWithoutImage } from "@/server/services/product-admin";
import { attachProductImage, removeExtraImage } from "@/server/services/product-image";
import { guarded } from "./guard";

const idSchema = z.uuid();

/** Gắn / thay ảnh sau khi trình duyệt đã tải lên Blob. */
export async function attachImageAction(
  productId: string,
  imageUrl: string,
  thumbUrl: string,
  position = 1,
) {
  return guarded(() =>
    attachProductImage(
      idSchema.parse(productId),
      z.string().max(2000).parse(imageUrl),
      z.string().max(2000).parse(thumbUrl),
      z.number().int().min(1).max(MAX_IMAGES).parse(position),
    ),
  );
}

/** Xóa ảnh phụ ô 2–5; ảnh chính (ô 1) không xóa bằng đường này. */
export async function removeExtraImageAction(productId: string, position: number) {
  return guarded(async () => {
    await removeExtraImage(
      idSchema.parse(productId),
      z.number().int().min(2).max(MAX_IMAGES).parse(position),
    );
    return { position };
  });
}

export async function createProductAction(raw: unknown) {
  return guarded(async () => {
    const p = await createProduct(raw);
    return { id: p.id };
  });
}

export async function updateProductAction(id: string, raw: unknown) {
  return guarded(async () => {
    await updateProduct(idSchema.parse(id), raw);
    return { id };
  });
}

export async function setActiveAction(ids: string[], active: boolean) {
  return guarded(async () => {
    const list = z.array(idSchema).max(500).parse(ids);
    const count = await setProductsActive(list, z.boolean().parse(active));
    return { count };
  });
}

/** Tra SP theo mã trong tên file ảnh (bước xem trước của /admin/images). */
export async function lookupSkusAction(skus: string[]) {
  return guarded(() => findProductsBySkus(z.array(z.string().max(200)).max(1000).parse(skus)));
}

export async function productsWithoutImageAction() {
  return guarded(() => summarizeProductsWithoutImage());
}
