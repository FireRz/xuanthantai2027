/**
 * Tham số URL của trang xem (ARCHITECTURE §5.1):
 *   ?brand=a,b&line=…&col=…,none&mat=…&typ=…&pr=…&kv=1&store=CH01&all=0|1&q=NTT&sort=…&view=grid|list&sp=NTT001&xem=hinh|so
 * Giá trị lạ hoặc không hợp lệ bị bỏ, không gây lỗi (ARCHITECTURE §5.1, T04.9).
 * Id nhãn/dòng/BST/tuổi vàng là UUID; cửa hàng theo mã.
 */
import { z } from "zod";
import type { Occasion } from "./occasion";

export const SORTS = ["sku", "updated", "price_asc", "price_desc", "shortage", "sold"] as const;
export type Sort = (typeof SORTS)[number];
export const VIEWS = ["grid", "list"] as const;
export type View = (typeof VIEWS)[number];

/** Kiểu sắp xếp bị ẩn ở chế độ "Chỉ xem hình" (dựa trên số lượng) — rơi về `sku`. */
export const PHOTO_HIDDEN_SORTS: readonly Sort[] = ["shortage", "sold"];

/** Các kiểu sắp xếp được phép chọn: chế độ "Chỉ xem hình" bỏ những kiểu dựa trên số lượng. */
export function visibleSorts(photo: boolean, showSales = true): Sort[] {
  return SORTS.filter(
    (s) => (showSales || s !== "sold") && !(photo && PHOTO_HIDDEN_SORTS.includes(s)),
  );
}

/** Giá trị đặc biệt của bộ lọc BST: SP không thuộc BST nào. */
export const NO_COLLECTION = "none";
/** Số SP mỗi lần tải (T03.5). */
export const PAGE_SIZE = 24;
const MAX_SHOWN = 3000;

export type CatalogDefaults = { photo: boolean; view: View; all: boolean };
export const CATALOG_DEFAULTS: CatalogDefaults = { photo: true, view: "grid", all: false };

/** Khi chuyển giữa các phạm vi, giữ lựa chọn hiện tại. Lần chọn đầu dùng mặc định. */
export function scopedAll(state: CatalogParams) {
  return state.store || state.kv ? state.all : (state.defaults ?? CATALOG_DEFAULTS).all;
}

export interface CatalogParams {
  defaults?: CatalogDefaults;
  /** Máy chủ cấp, không đọc từ URL. */
  showSales?: boolean;
  dip: Occasion;
  brand: string[];
  line: string[];
  /** Id BST hoặc NO_COLLECTION. */
  col: string[];
  mat: string[];
  /** Id chủng loại. */
  typ: string[];
  /** Id khung giá (ADR-010). */
  pr: string[];
  /** Khu vực (ASM): số liệu = tổng các cửa hàng trong khu vực; có `store` thì `store` được ưu tiên. */
  kv: string | null;
  store: string | null;
  /** Hiện tất cả mã (tắt lọc phân hàng) khi đã chọn cửa hàng hoặc khu vực (ADR-002 D6). */
  all: boolean;
  q: string;
  sort: Sort;
  view: View;
  sp: string | null;
  /** Số SP đang hiển thị (tải thêm tăng dần). */
  n: number;
  /** Chế độ "Chỉ xem hình" (?xem=hinh|so): ẩn mọi số lượng/trạng thái (ADR-011). */
  photo: boolean;
}

export type RawSearchParams = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (s: string) => UUID.test(s);

const rawString = z.union([z.string(), z.array(z.string())]).optional();
/** Tham số lặp (?a=1&a=2) lấy giá trị đầu. */
const single = rawString.transform((v) => (Array.isArray(v) ? v[0] : v));

/** Danh sách phân tách bằng dấu phẩy: bỏ rỗng, bỏ trùng, bỏ giá trị không qua `accept`. */
const listOf = (accept: (s: string) => boolean) =>
  rawString.transform((v) => {
    const parts = (Array.isArray(v) ? v : [v])
      .flatMap((s) => (s ?? "").split(","))
      .map((s) => s.trim())
      .filter((s) => s !== "" && accept(s));
    return [...new Set(parts)];
  });

const schema = z.object({
  dip: single.transform((v): Occasion => (v === "valentine" ? "VALENTINE" : "THAN_TAI")),
  brand: listOf(isId),
  line: listOf(isId),
  col: listOf((s) => s === NO_COLLECTION || isId(s)),
  mat: listOf(isId),
  typ: listOf(isId),
  pr: listOf(isId),
  kv: single.transform((v) => v?.trim().slice(0, 40) || null),
  store: single.transform((v) => v?.trim() || null),
  all: single,
  q: single.transform((v) => (v ?? "").trim().slice(0, 100)),
  sort: single.transform((v): Sort => (SORTS.includes(v as Sort) ? (v as Sort) : "sku")),
  view: single,
  sp: single.transform((v) => v?.trim() || null),
  xem: single,
  n: single.transform((v) => {
    const n = Number.parseInt(v ?? "", 10);
    return Number.isFinite(n) && n >= PAGE_SIZE ? Math.min(n, MAX_SHOWN) : PAGE_SIZE;
  }),
});

/** Đọc tham số URL (Zod); giá trị không hợp lệ bị bỏ, không bao giờ ném lỗi. */
export function parseCatalogParams(
  raw: RawSearchParams,
  defaults = CATALOG_DEFAULTS,
): CatalogParams {
  const { xem, view, all, ...rest } = schema.parse(raw);
  const photo = xem === "so" ? false : xem === "hinh" ? true : defaults.photo;
  const sort = photo && PHOTO_HIDDEN_SORTS.includes(rest.sort) ? "sku" : rest.sort;
  return {
    ...rest,
    defaults,
    photo,
    sort,
    view: view === "grid" || view === "list" ? view : defaults.view,
    all: Boolean(rest.store || rest.kv) && (all === "1" || (all !== "0" && defaults.all)),
  };
}

/** Ghép lại thành chuỗi truy vấn; bỏ giá trị mặc định cho URL gọn. */
export function buildCatalogQuery(p: Partial<CatalogParams>): string {
  const u = new URLSearchParams();
  const defaults = p.defaults ?? CATALOG_DEFAULTS;
  if (p.brand?.length) u.set("brand", p.brand.join(","));
  if (p.line?.length) u.set("line", p.line.join(","));
  if (p.col?.length) u.set("col", p.col.join(","));
  if (p.mat?.length) u.set("mat", p.mat.join(","));
  if (p.typ?.length) u.set("typ", p.typ.join(","));
  if (p.pr?.length) u.set("pr", p.pr.join(","));
  if (p.kv) u.set("kv", p.kv);
  if (p.store) u.set("store", p.store);
  if ((p.store || p.kv) && p.all !== undefined && p.all !== defaults.all)
    u.set("all", p.all ? "1" : "0");
  if (p.q) u.set("q", p.q);
  if (p.sort && p.sort !== "sku") u.set("sort", p.sort);
  if (p.view && p.view !== defaults.view) u.set("view", p.view);
  if (p.sp) u.set("sp", p.sp);
  if (p.photo !== undefined && p.photo !== defaults.photo) u.set("xem", p.photo ? "hinh" : "so");
  if (p.n && p.n > PAGE_SIZE) u.set("n", String(p.n));
  if (p.dip === "VALENTINE") u.set("dip", "valentine");
  const s = u.toString();
  return s ? `?${s}` : "";
}

/** Số bộ lọc nhóm (nhãn, dòng, BST, tuổi vàng, chủng loại, khung giá) đang chọn — để hiện trên nút "Lọc (n)". */
export function countGroupFilters(
  p: Pick<CatalogParams, "brand" | "line" | "col" | "mat" | "typ" | "pr">,
) {
  return p.brand.length + p.line.length + p.col.length + p.mat.length + p.typ.length + p.pr.length;
}

/** Có bộ lọc/tìm kiếm/khu vực/cửa hàng nào đang áp dụng không (để hiện "Xóa lọc"). */
export function hasActiveFilter(p: CatalogParams) {
  return Boolean(p.kv || p.store || p.q || countGroupFilters(p) > 0);
}

/** Dòng/BST thuộc nhãn nào — dùng để bỏ lựa chọn không còn hợp lệ khi đổi nhãn (B3, T04.9). */
export interface OwnedOption {
  id: string;
  brandId: string;
}

/**
 * Đổi nhãn thì bỏ dòng/BST không thuộc các nhãn đang chọn (không chọn nhãn nào = không ràng buộc).
 * "Không thuộc BST" luôn được giữ. Id không biết (đã ẩn/xóa) cũng bị bỏ.
 */
export function pruneInvalidSelections<T extends Pick<CatalogParams, "brand" | "line" | "col">>(
  p: T,
  lines: OwnedOption[],
  collections: OwnedOption[],
): T {
  if (p.brand.length === 0) {
    const knownLine = new Set(lines.map((o) => o.id));
    const knownCol = new Set(collections.map((o) => o.id));
    return {
      ...p,
      line: p.line.filter((id) => knownLine.has(id)),
      col: p.col.filter((id) => id === NO_COLLECTION || knownCol.has(id)),
    };
  }
  const brands = new Set(p.brand);
  const okLine = new Set(lines.filter((o) => brands.has(o.brandId)).map((o) => o.id));
  const okCol = new Set(collections.filter((o) => brands.has(o.brandId)).map((o) => o.id));
  return {
    ...p,
    line: p.line.filter((id) => okLine.has(id)),
    col: p.col.filter((id) => id === NO_COLLECTION || okCol.has(id)),
  };
}
