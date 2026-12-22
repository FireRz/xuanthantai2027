import { prisma } from "@/server/db";
import type { CatalogParams } from "@/lib/catalog-params";
import type { ProductDetail } from "./product-detail";

export type ViewerParams = CatalogParams & { showSales: boolean };

export const SALES_KEY = "viewer.showSales";

export async function salesVisible() {
  const setting = await prisma.appSetting.findUnique({ where: { key: SALES_KEY } });
  return setting === null || setting.value === "true";
}

// Không nhận quyền hiển thị từ URL, kể cả khi người xem tự nhập sort=sold.
export async function viewerParams(params: CatalogParams): Promise<ViewerParams> {
  let showSales = await salesVisible();
  if (!showSales) {
    const { requireAdmin, UnauthorizedError } = await import("@/server/auth/require-admin");
    try {
      await requireAdmin();
      showSales = true;
    } catch (error) {
      if (!(error instanceof UnauthorizedError)) throw error;
    }
  }
  return { ...params, showSales, sort: !showSales && params.sort === "sold" ? "sku" : params.sort };
}

export function forViewer<T extends { sold?: number; sellRate?: number | null }>(
  row: T,
  showSales: boolean,
) {
  if (showSales) return row;
  const rest = { ...row };
  delete rest.sold;
  delete rest.sellRate;
  return rest;
}

export function viewerDetail(detail: ProductDetail, showSales: boolean) {
  if (showSales) return detail;
  const { totalSold, stores, scope, ...rest } = detail;
  void totalSold;
  return {
    ...rest,
    stores: stores.map((row) => forViewer(row, false)),
    scope: scope && forViewer(scope, false),
  };
}
