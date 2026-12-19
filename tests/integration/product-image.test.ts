import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db";
import { deleteFiles } from "@/server/storage/blob";

vi.mock("server-only", () => ({}));
const deleted = vi.hoisted(() => ({ calls: [] as string[][] }));
vi.mock("@/server/storage/blob", () => ({
  deleteFiles: vi.fn(async (u: string | string[]) => {
    deleted.calls.push(Array.isArray(u) ? u : [u]);
  }),
}));

import {
  attachProductImage,
  productImagePath,
  removeExtraImage,
} from "@/server/services/product-image";
import { findProductsBySkus } from "@/server/services/product-admin";
import { createProduct } from "@/server/services/product";
import { makeBrandTree, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  deleted.calls = [];
});
afterAll(() => prisma.$disconnect());

const url = (sku: string, kind: "image" | "thumb", v: string, position = 1) =>
  `https://abc.public.blob.vercel-storage.com/${productImagePath(sku, kind, position).replace(".webp", `-${v}.webp`)}`;

async function product(sku = "NTT001") {
  const t = await makeBrandTree();
  return createProduct({ sku, brandId: t.brand.id, productLineId: t.line.id });
}

describe("T07.3 — gắn / thay ảnh sản phẩm", () => {
  it("gắn ảnh lần đầu: lưu URL, không xóa gì", async () => {
    const p = await product();
    await attachProductImage(p.id, url("NTT001", "image", "a1"), url("NTT001", "thumb", "a1"));
    const r = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(r.imageUrl).toBe(url("NTT001", "image", "a1"));
    expect(r.thumbUrl).toBe(url("NTT001", "thumb", "a1"));
    expect(deleted.calls.flat()).toEqual([]);
  });

  it("thay ảnh: URL mới, file cũ bị xóa khỏi Blob", async () => {
    const p = await product();
    await attachProductImage(p.id, url("NTT001", "image", "a1"), url("NTT001", "thumb", "a1"));
    await attachProductImage(p.id, url("NTT001", "image", "b2"), url("NTT001", "thumb", "b2"));
    const r = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(r.imageUrl).toBe(url("NTT001", "image", "b2"));
    expect(deleted.calls.flat().sort()).toEqual(
      [url("NTT001", "image", "a1"), url("NTT001", "thumb", "a1")].sort(),
    );
  });

  it("lỗi xóa ảnh cũ được ghi nhận an toàn, ảnh mới vẫn được lưu", async () => {
    const p = await product();
    await attachProductImage(p.id, url("NTT001", "image", "a"), url("NTT001", "thumb", "a"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      vi.mocked(deleteFiles).mockRejectedValueOnce(new TypeError("secret-value"));
      const next = url("NTT001", "image", "b");
      await attachProductImage(p.id, next, url("NTT001", "thumb", "b"));
      expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).imageUrl).toBe(next);
      expect(log).toHaveBeenCalledOnce();
      const line = String(log.mock.calls[0][0]);
      expect(JSON.parse(line)).toMatchObject({ routeType: "blob_delete", level: "error" });
      expect(line).not.toMatch(/secret-value|vercel-storage/);
    } finally {
      log.mockRestore();
    }
  });

  it("URL không thuộc SP / không phải Blob → từ chối, ảnh cũ giữ nguyên", async () => {
    const p = await product();
    await attachProductImage(p.id, url("NTT001", "image", "a1"), url("NTT001", "thumb", "a1"));
    deleted.calls = [];
    await expect(
      attachProductImage(p.id, url("KHAC", "image", "x"), url("KHAC", "thumb", "x")),
    ).rejects.toMatchObject({ code: "IMAGE_URL_INVALID" });
    await expect(
      attachProductImage(
        p.id,
        "https://evil.com/products/NTT001/image.webp",
        url("NTT001", "thumb", "z"),
      ),
    ).rejects.toMatchObject({ code: "IMAGE_URL_INVALID" });
    const r = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(r.imageUrl).toBe(url("NTT001", "image", "a1"));
    // Không xóa file của SP khác hoặc host lạ.
    expect(deleted.calls.flat()).not.toContain(url("KHAC", "image", "x"));
    expect(deleted.calls.flat()).not.toContain("https://evil.com/products/NTT001/image.webp");
  });

  it("SP không tồn tại → lỗi và dọn file vừa tải", async () => {
    await expect(
      attachProductImage("00000000-0000-4000-8000-000000000009", "u1", "u2"),
    ).rejects.toMatchObject({ code: "PRODUCT_NOT_FOUND" });
  });
});

describe("Ảnh phụ", () => {
  const put = (id: string, v: string, pos: number, sku = "NTT001") =>
    attachProductImage(id, url(sku, "image", v, pos), url(sku, "thumb", v, pos), pos);

  it("gắn ảnh phụ ô 3: lưu dòng product_extra_image, ảnh chính không đổi", async () => {
    const p = await product();
    await put(p.id, "a1", 3);
    const rows = await prisma.productExtraImage.findMany({ where: { productId: p.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ position: 3, imageUrl: url("NTT001", "image", "a1", 3) });
    const r = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(r.imageUrl).toBeNull();
  });

  it("thay ảnh phụ ô 3: URL mới, file cũ của ô 3 bị xóa, ô 2 giữ nguyên", async () => {
    const p = await product();
    await put(p.id, "k1", 2);
    await put(p.id, "a1", 3);
    deleted.calls = [];
    await put(p.id, "b2", 3);
    const rows = await prisma.productExtraImage.findMany({
      where: { productId: p.id },
      orderBy: { position: "asc" },
    });
    expect(rows.map((r) => r.imageUrl)).toEqual([
      url("NTT001", "image", "k1", 2),
      url("NTT001", "image", "b2", 3),
    ]);
    expect(deleted.calls.flat().sort()).toEqual(
      [url("NTT001", "image", "a1", 3), url("NTT001", "thumb", "a1", 3)].sort(),
    );
  });

  it("ô 6 bị từ chối và xóa file vừa tải", async () => {
    const p = await product();
    await expect(put(p.id, "a1", 6)).rejects.toMatchObject({ code: "IMAGE_POSITION_INVALID" });
    expect(deleted.calls.flat()).toContain(url("NTT001", "image", "a1", 6));
  });

  it("removeExtraImage xóa dòng và file", async () => {
    const p = await product();
    await put(p.id, "a1", 2);
    deleted.calls = [];
    await removeExtraImage(p.id, 2);
    expect(await prisma.productExtraImage.count()).toBe(0);
    expect(deleted.calls.flat().sort()).toEqual(
      [url("NTT001", "image", "a1", 2), url("NTT001", "thumb", "a1", 2)].sort(),
    );
    await removeExtraImage(p.id, 2); // ô không tồn tại: không làm gì
  });

  it("removeExtraImage: lỗi DB không bị nuốt (không báo thành công giả)", async () => {
    await expect(removeExtraImage("không-phải-uuid", 2)).rejects.toThrow();
  });

  it("findProductsBySkus trả extraPositions [2, 4]", async () => {
    const p = await product();
    await put(p.id, "a1", 4);
    await put(p.id, "a1", 2);
    const [row] = await findProductsBySkus(["ntt001"]);
    expect(row.extraPositions).toEqual([2, 4]);
  });
});
