import type { StoreQtyRow } from "@/server/services/product-detail";
import { sellThrough } from "./metrics";
import { normalizeText } from "./normalize-text";
import { STATUS_LABEL, stockStatus } from "./status";

export const storeColumns = {
  code: "Cửa hàng",
  ordered: "BPH",
  received: "Về",
  shortage: "Thiếu",
  rate: "%",
  sold: "Bán",
  stock: "Tồn",
  sellThrough: "% Bán",
  status: "Trạng thái",
} as const;
export type StoreSort = { key: keyof typeof storeColumns; descending: boolean };

const collator = new Intl.Collator("vi", { numeric: true });
const active = (s: StoreQtyRow) => s.metrics.received > 0 || (s.sold ?? 0) > 0;
const fold = (text: string) =>
  normalizeText(text).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

function value(s: StoreQtyRow, key: StoreSort["key"]) {
  switch (key) {
    case "sold":
      return s.sold ?? 0;
    case "code":
    case "stock":
      return s[key];
    case "sellThrough":
      return sellThrough(s.sold ?? 0, s.stock);
    case "status":
      return STATUS_LABEL[stockStatus(s.metrics)];
    default:
      return s.metrics[key];
  }
}

export function storeRows(
  stores: readonly StoreQtyRow[],
  sort: StoreSort | null,
  query: string,
  receivedOrSold: boolean,
  inStock: boolean,
) {
  const q = fold(query);
  return stores
    .filter(
      (s) =>
        (!receivedOrSold || active(s)) &&
        (!inStock || s.stock > 0) &&
        (!q || fold(s.code).includes(q) || fold(s.name).includes(q)),
    )
    .sort((a, b) => {
      const code = collator.compare(a.code, b.code);
      if (!sort) return Number(active(b)) - Number(active(a)) || code;
      const x = value(a, sort.key),
        y = value(b, sort.key);
      // Dấu “—” luôn ở cuối, cả khi xếp giảm dần.
      if (x === null || y === null) return Number(x === null) - Number(y === null) || code;
      const diff =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : collator.compare(String(x), String(y));
      return (sort.descending ? -diff : diff) || code;
    });
}
