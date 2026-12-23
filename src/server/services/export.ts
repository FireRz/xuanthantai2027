import { listProducts, type ProductListItem, type Scope } from "./catalog";
import type { CatalogParams } from "@/lib/catalog-params";
import type { Occasion } from "@/lib/occasion";

export interface ViewerExport {
  dip: Occasion;
  items: ProductListItem[];
  scope: Scope;
  /** Thời điểm xuất (ghi vào tiêu đề file). */
  exportedAt: Date;
}

/**
 * Danh sách SP để xuất cho người xem (F11): đúng bộ lọc, tìm kiếm, sắp xếp, phạm vi cửa hàng và
 * công tắc "Xem tất cả SP" như đang xem trên trang danh mục — dùng lại `listProducts`, không phân trang.
 */
export async function viewerList(
  params: Pick<CatalogParams, "store" | "all" | "q" | "showSales"> &
    Partial<
      Pick<CatalogParams, "brand" | "line" | "col" | "mat" | "typ" | "pr" | "sort" | "kv" | "dip">
    >,
  now: Date = new Date(),
): Promise<ViewerExport> {
  const { items, scope } = await listProducts({ ...params, limit: null, offset: 0 });
  return { items, scope, dip: params.dip ?? "THAN_TAI", exportedAt: now };
}
