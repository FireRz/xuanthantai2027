import { prisma } from "@/server/db";
import { CATALOG_DEFAULTS, type CatalogDefaults, type CatalogParams } from "@/lib/catalog-params";
import type { ProductDetail } from "./product-detail";

export type ViewerParams = CatalogParams & { showSales: boolean };

export const SALES_KEY = "viewer.showSales";

export const DEFAULT_KEYS = {
  photo: "viewer.defaultPhoto",
  view: "viewer.defaultView",
  all: "viewer.defaultAll",
} as const;

export async function viewerSettings() {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: [SALES_KEY, ...Object.values(DEFAULT_KEYS)] } },
  });
  const values = new Map(rows.map(({ key, value }) => [key, value]));
  const bool = (key: string, fallback: boolean) => {
    const value = values.get(key);
    return value === "true" ? true : value === "false" ? false : fallback;
  };
  const defaults: CatalogDefaults = {
    photo: bool(DEFAULT_KEYS.photo, CATALOG_DEFAULTS.photo),
    all: bool(DEFAULT_KEYS.all, CATALOG_DEFAULTS.all),
    view: values.get(DEFAULT_KEYS.view) === "list" ? "list" : "grid",
  };
  return { defaults, showSales: !values.has(SALES_KEY) || values.get(SALES_KEY) === "true" };
}

// Không nhận quyền hiển thị từ URL, kể cả khi người xem tự nhập sort=sold.
export async function viewerParams(
  params: CatalogParams,
  showSales: boolean,
): Promise<ViewerParams> {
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
