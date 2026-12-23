import type { CatalogParams } from "@/lib/catalog-params";
import { getFacetCounts } from "@/server/services/catalog";
import { SortMenu } from "./catalog-toolbar";
import { FilterBar } from "./filter-bar";

/** Đếm số SP cho từng lựa chọn (máy chủ) rồi dựng thanh lọc + sắp xếp. */
export async function FilterSection({ params }: { params: CatalogParams }) {
  const facets = await getFacetCounts(params);
  return <FilterBar facets={facets} toolbar={<SortMenu />} />;
}
