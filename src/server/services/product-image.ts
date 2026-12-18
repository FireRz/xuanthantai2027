import { logError } from "@/lib/error-log";
import { prisma } from "@/server/db";
import { DomainError } from "@/server/errors";
import { deleteFiles } from "@/server/storage/blob";
import { PRODUCT_IMAGE_PREFIX } from "@/server/storage/upload-policy";

/**
 * Gắn / thay ảnh SP (ADR-008 P3): mỗi SP 1 ảnh (+ thumbnail), tên file = mã SP.
 * Trình duyệt tải thẳng lên Blob rồi gọi đây với URL; ảnh cũ bị xóa khỏi Blob.
 */

const BLOB_HOST = /\.blob\.vercel-storage\.com$/i;

// Không ghi URL, token hoặc thông điệp gốc của SDK vào log.
async function cleanupImages(urls: string[]) {
  if (!urls.length) return;
  try {
    await deleteFiles(urls);
  } catch (err) {
    const type = err instanceof Error ? err.constructor.name : "Unknown";
    logError(new Error(`Không xóa được ${urls.length} tệp ảnh trên Blob (${type}).`), {
      routeType: "blob_delete",
    });
  }
}

/**
 * Đường dẫn Blob của ảnh SP: ô 1 = `products/<mã>/image.webp` (+ `thumb.webp`),
 * ô N ≥ 2 = `products/<mã>/<N>/image.webp`.
 */
export const productImagePath = (sku: string, kind: "image" | "thumb", position = 1) =>
  `${PRODUCT_IMAGE_PREFIX}${sku}/${position > 1 ? `${position}/` : ""}${kind}.webp`;

/** URL phải là file trong thư mục `products/<mã SP>/` của chính store Blob. */
export function isProductImageUrl(url: string, sku: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || !BLOB_HOST.test(u.hostname)) return false;
  const path = decodeURIComponent(u.pathname).replace(/^\//, "");
  return path.toLowerCase().startsWith(`${PRODUCT_IMAGE_PREFIX}${sku}/`.toLowerCase());
}

export async function attachProductImage(
  productId: string,
  imageUrl: string,
  thumbUrl: string,
  position = 1,
) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, sku: true, imageUrl: true, thumbUrl: true },
  });
  const fresh = [imageUrl, thumbUrl];
  if (!Number.isInteger(position) || position < 1 || position > 5) {
    if (product) await cleanupImages(fresh.filter((u) => isProductImageUrl(u, product.sku)));
    throw new DomainError("IMAGE_POSITION_INVALID", "Ô ảnh phải từ 1 đến 5");
  }
  if (!product) {
    await cleanupImages(fresh);
    throw new DomainError("PRODUCT_NOT_FOUND", "Sản phẩm không tồn tại");
  }
  if (!fresh.every((u) => isProductImageUrl(u, product.sku)) || imageUrl === thumbUrl) {
    // Không xóa file lạ: chỉ xóa nếu chắc là file ảnh SP của store mình.
    await cleanupImages(fresh.filter((u) => isProductImageUrl(u, product.sku)));
    throw new DomainError("IMAGE_URL_INVALID", "Địa chỉ ảnh không hợp lệ");
  }

  let oldUrls: (string | null)[];
  try {
    if (position === 1) {
      await prisma.product.update({ where: { id: productId }, data: { imageUrl, thumbUrl } });
      oldUrls = [product.imageUrl, product.thumbUrl];
    } else {
      const key = { productId_position: { productId, position } };
      const prev = await prisma.productExtraImage.findUnique({ where: key });
      await prisma.productExtraImage.upsert({
        where: key,
        create: { productId, position, imageUrl, thumbUrl },
        update: { imageUrl, thumbUrl },
      });
      oldUrls = [prev?.imageUrl ?? null, prev?.thumbUrl ?? null];
    }
  } catch (e) {
    await cleanupImages(fresh);
    throw e;
  }
  // Ảnh mới đã gắn xong mới xóa ảnh cũ; lỗi xóa không làm hỏng việc thay ảnh.
  const old = oldUrls.filter((u): u is string => !!u && !fresh.includes(u));
  await cleanupImages(old);
  return { imageUrl, thumbUrl };
}

/** Xóa ảnh phụ ô 2–5 (dòng + file Blob); ô không có ảnh thì bỏ qua. */
export async function removeExtraImage(productId: string, position: number): Promise<void> {
  const key = { productId_position: { productId, position } };
  const row = await prisma.productExtraImage.findUnique({ where: key });
  if (!row) return;
  // deleteMany: hai lần xóa cùng lúc không văng lỗi "không tìm thấy"; lỗi DB thật vẫn nổi lên.
  const { count } = await prisma.productExtraImage.deleteMany({ where: { productId, position } });
  if (count > 0) await cleanupImages([row.imageUrl, row.thumbUrl]);
}
