import { isAcceptedImage } from "@/lib/image-resize";

/**
 * Đối chiếu file ảnh với mã SP khi tải hàng loạt (ADR-006, ADR-008 P3):
 * tên file bỏ đuôi = mã SP (ô 1, ảnh chính) hoặc `<mã>_<N>` (ô N = 2…5, ảnh phụ),
 * không phân biệt hoa/thường.
 */

/** Tối đa số ảnh / SP: ô 1 = ảnh chính, ô 2–5 = ảnh phụ. */
export const MAX_IMAGES = 5;

export interface BatchFile {
  /** Tên file (không kèm thư mục). */
  name: string;
  blob: Blob;
}

export interface KnownProduct {
  id: string;
  sku: string;
  hasImage: boolean;
  /** Các ô 2–5 đang có ảnh phụ. */
  extraPositions: number[];
}

/**
 * "NTT001.jpg" → { sku: "NTT001", position: 1 }; "NTT001_3.jpg" → { sku: "NTT001", position: 3 }.
 * Phần sau dấu _ CUỐI là số nhưng không thuộc "2"…"5" (_1, _6, _02) → position null (hậu tố sai).
 * Tên có nhiều dấu chấm chỉ bỏ đuôi cuối.
 */
export function parseImageName(name: string): { sku: string; position: number | null } {
  const base = name
    .replace(/\.[^.]*$/, "")
    .trim()
    .toUpperCase();
  const m = /^(.+)_(\d+)$/.exec(base);
  if (!m) return { sku: base, position: 1 };
  const ok = /^[2-9]$/.test(m[2]) && Number(m[2]) <= MAX_IMAGES;
  return { sku: m[1], position: ok ? Number(m[2]) : null };
}

/** "NTT001.jpg" → "NTT001"; "NTT001_2.jpg" → "NTT001". */
export const skuFromFileName = (name: string): string => parseImageName(name).sku;

export type BatchEntry =
  | { kind: "matched"; file: BatchFile; product: KnownProduct; position: number; replaces: boolean }
  | { kind: "unmatched"; file: BatchFile; reason: string }
  | { kind: "duplicate"; file: BatchFile; sku: string }
  | { kind: "invalid"; file: BatchFile; reason: string };

export interface BatchPlan {
  entries: BatchEntry[];
  matched: Extract<BatchEntry, { kind: "matched" }>[];
  unmatched: Extract<BatchEntry, { kind: "unmatched" }>[];
  duplicates: Extract<BatchEntry, { kind: "duplicate" }>[];
  invalid: Extract<BatchEntry, { kind: "invalid" }>[];
}

/** Mã SP (đã chuẩn hóa) xuất hiện trong danh sách file hợp lệ — dùng để hỏi server. */
export function candidateSkus(files: BatchFile[]): string[] {
  const set = new Set<string>();
  for (const f of files)
    if (isAcceptedImage({ name: f.name, type: f.blob.type })) {
      const sku = skuFromFileName(f.name);
      if (sku) set.add(sku);
    }
  return [...set];
}

/**
 * Xếp từng file vào: khớp / không khớp / trùng mã / không hợp lệ.
 * Hai file cùng mã → cả hai vào "trùng mã" và KHÔNG file nào được gắn (không đoán ảnh nào đúng).
 */
export function planBatch(files: BatchFile[], products: KnownProduct[]): BatchPlan {
  const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
  const counts = new Map<string, number>();
  for (const f of files) {
    if (!isAcceptedImage({ name: f.name, type: f.blob.type })) continue;
    const { sku, position } = parseImageName(f.name);
    if (position === null) continue;
    const k = `${sku}#${position}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }

  const entries: BatchEntry[] = files.map((file): BatchEntry => {
    if (!isAcceptedImage({ name: file.name, type: file.blob.type })) {
      return { kind: "invalid", file, reason: "Không phải ảnh JPG, PNG hoặc WEBP" };
    }
    const { sku, position } = parseImageName(file.name);
    if (!sku) return { kind: "unmatched", file, reason: "Tên file trống" };
    if (position === null) {
      return { kind: "unmatched", file, reason: "Ảnh phụ chỉ nhận _2 đến _5" };
    }
    if ((counts.get(`${sku}#${position}`) ?? 0) > 1) return { kind: "duplicate", file, sku };
    const product = bySku.get(sku);
    if (!product) {
      return { kind: "unmatched", file, reason: `Không có sản phẩm mã "${sku}"` };
    }
    const replaces = position === 1 ? product.hasImage : product.extraPositions.includes(position);
    return { kind: "matched", file, product, position, replaces };
  });

  return {
    entries,
    matched: entries.filter((e) => e.kind === "matched"),
    unmatched: entries.filter((e) => e.kind === "unmatched"),
    duplicates: entries.filter((e) => e.kind === "duplicate"),
    invalid: entries.filter((e) => e.kind === "invalid"),
  };
}
