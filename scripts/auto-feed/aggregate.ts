import { normalizeCode } from "@/lib/excel-template";
import { readRows } from "./reader";
import { dataDay } from "./sources";

export const headers = {
  ordered: { D: "A", E: "B", F: "C" },
  received: { D: "Material", E: "Plant", H: "Goods Receipt Quantity", K: "Posting Date GR" },
  sold: {
    A: "Date_today",
    B: "Plant Code",
    C: "Channel Code",
    M: "Product Code",
    P: "SD. Sales Qty | Return | KCR",
  },
  stock: {
    A: "Material type",
    C: "Storage location",
    D: "Descr. of Storage Loc.",
    E: "Material",
    J: "Plant",
    K: "Unrestricted",
    L: "Blocked",
    M: "Transit and Transfer",
  },
};
export type Source = keyof typeof headers;
export const sources = Object.keys(headers) as Source[];
export const quantities = () => ({ ordered: 0, received: 0, sold: 0, stock: 0 });
export type Pair = ReturnType<typeof quantities> & { sku: string; store: string; rows: number };
export const pairKey = (sku: string, store: string) => JSON.stringify([sku, store]);
export const defaults = {
  webExportPath: "D:/AutoFeed/web-report.xlsx",
  orderFile: "E:/BI INCENTIVE/FACT/FACT_BPH/FACT_BPH UPDATE.xlsx",
  receiptDir: "E:/BI INCENTIVE/FACT/FACT_NHẬP",
  saleDir: "E:/BI INCENTIVE/FACT/FACT_SALE/2026",
  stockFile: "E:/ZMMR0023/ZMMR0023.xlsx",
  out: "D:/AutoFeed/out",
  time: "07:50",
  cutoff: "10:15",
  timeoutMinutes: 14,
  staleDays: 4,
  retentionDays: 30,
  webExportMaxDays: 14,
  maxAnomalies: 0,
  materialTypes: ["ZF01", "ZT01"],
  ignoredPlants: [
    "1011",
    "1226",
    "1261",
    "1321",
    "1341",
    "1349",
    "1453",
    "1533",
    "1589",
    "1593",
    "1606",
    "1616",
    "1625",
    "1633",
    "1636",
  ],
  ignoredPlantReasons: {
    "1226": "Đã đóng cửa",
    "1261": "Đã đóng cửa",
    "1321": "Đã đóng cửa",
    "1341": "Đã đóng cửa",
    "1349": "Đã đóng cửa",
    "1453": "Đã đóng cửa",
    "1533": "Đã đóng cửa",
    "1589": "Đã đóng cửa",
    "1593": "Đã đóng cửa",
    "1606": "Đã đóng cửa",
    "1616": "Đã đóng cửa",
    "1625": "Đã đóng cửa",
    "1633": "Đã đóng cửa",
    "1636": "Đã đóng cửa",
    "1011": "Kho DC",
  } as Record<string, string>,
};
export type Config = typeof defaults;
const fold = (s: string) =>
  normalizeCode(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/Đ/g, "D")
    .replace(/[^A-Z0-9]/g, "");
function dateOf(s: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) {
    const iso = [m[3], m[2], m[1]].join("-");
    if (new Date(iso).toISOString().slice(0, 10) === iso) return iso;
  }
  if (/^\d{5}$/.test(s)) return new Date((Number(s) - 25569) * 86400000).toISOString().slice(0, 10);
  throw Error("Ngày không hợp lệ");
}
export class Feed {
  pairs = new Map<string, Pair>();
  skuByPrefix = new Map<string, string>();
  stores = new Set<string>();
  inScope(sku: string, store: string) {
    return this.skuByPrefix.get(sku.slice(0, 13)) === sku && this.stores.has(store);
  }
  locations = new Map<
    string,
    { code: string; description: string; excluded: boolean; matched: boolean }
  >();
  review = new Map<string, { source: Source; material: string; rows: number; total: number }>();
  warnings: string[] = [];
  anomalies = 0;
  ignored = new Map<string, ReturnType<typeof quantities> & { rows: number }>();
  constructor(
    readonly config: Config,
    readonly day: string,
  ) {
    for (const code of config.ignoredPlants)
      this.ignored.set(normalizeCode(code), { rows: 0, ...quantities() });
  }
  async add(source: Source, path: string) {
    const stats = {
      rows: 0,
      valid: 0,
      excluded: 0,
      total: 0,
      accepted: 0,
      missingGR: 0,
      ignored: 0,
    };
    const spec = headers[source];
    let year = "",
      month = "",
      checked = false;
    const sale = source === "sold";
    await readRows(path, Object.keys(spec), (n, r) => {
      if (sale && n < 5) {
        if (fold(r.A ?? "") === "YEAR") year = r.B;
        if (fold(r.A ?? "") === "MONTH") month = fold(r.B ?? "");
        return;
      }
      if (n === (sale ? 5 : 1)) {
        for (const [k, h] of Object.entries(spec))
          if (fold(r[k] ?? "") !== fold(h)) throw Error(source + " sai tiêu đề " + k + n);
        if (sale && (year !== dataDay(this.day).slice(0, 4) || month !== "ALL"))
          throw Error("Sai Year/Month của Pivot");
        checked = true;
        return;
      }
      if (!checked) throw Error("Thiếu tiêu đề " + source);
      if (!Object.values(r).some(Boolean)) return;
      stats.rows++;
      const number = (key: string) => {
        const v = r[key];
        if (!v || !Number.isFinite(Number(v))) throw Error(source + " thiếu/sai lượng " + key + n);
        return Number(v);
      };
      let material = r.D,
        store = r.E,
        qty: number;
      if (source === "stock") {
        const code = normalizeCode(r.C ?? ""),
          description = r.D ?? "";
        const matched = /BAOHANH|TTBH|MUALAI|BH(?:NHAN|TRA)/.test(fold(description));
        const excluded = matched;
        this.locations.set(JSON.stringify([code, description]), {
          code,
          description,
          excluded,
          matched,
        });
        if (!this.config.materialTypes.includes(normalizeCode(r.A ?? "")) || excluded) return;
        material = r.E;
        store = r.J;
        qty = number("K") + number("L") + number("M");
      } else if (source === "sold") {
        if (
          [r.A, r.B, r.C, r.M].some((v) => /^(GRANDTOTAL|TOTAL|TONGCONG|TONG)$/.test(fold(v ?? "")))
        )
          return;
        const date = dateOf(r.A ?? "");
        if (date.slice(0, 4) !== year || date > this.day || !["10", "20"].includes(r.C))
          throw Error("Sai ngày/kênh Bán dòng " + n);
        material = r.M;
        store = r.B;
        qty = number("P");
      } else if (source === "received") {
        qty = number("H");
        if (qty > 0 && !r.K) stats.missingGR++;
        if (r.K && dateOf(r.K) > this.day) throw Error("Ngày GR tương lai dòng " + n);
      } else qty = number("F");
      stats.total += qty;
      store = normalizeCode(store ?? "").replace(/^(\d+)\.0+$/, "$1");
      material = normalizeCode(material ?? "");
      if (material.length !== 17) {
        const key = source + ":" + material;
        const item = this.review.get(key) ?? { source, material, rows: 0, total: 0 };
        item.rows++;
        item.total += qty;
        this.review.set(key, item);
        return;
      }
      const ignored = this.ignored.get(store);
      if (ignored) {
        stats.ignored++;
        ignored.rows++;
        ignored[source] += qty;
        return;
      }
      const sku = this.skuByPrefix.get(material.slice(0, 13)) ?? material.slice(0, 13);
      if (!store || /\s/.test(sku) || /^\d+\.\d+$/.test(store))
        throw Error(source + " sai khóa dòng " + n);
      if (qty < 0 || !Number.isInteger(qty) || qty > 2e9) {
        const included = this.inScope(sku, store);
        if (included) this.anomalies++;
        if (this.anomalies <= 10)
          this.warnings.push(
            source +
              " dòng " +
              n +
              " lượng bất thường " +
              qty +
              " " +
              sku +
              " / " +
              store +
              (included ? "" : " (ngoài danh mục)"),
          );
      }
      stats.valid++;
      stats.accepted += qty;
      const key = pairKey(sku, store);
      const pair = this.pairs.get(key) ?? { sku, store, rows: 0, ...quantities() };
      pair.rows++;
      pair[source] += qty;
      this.pairs.set(key, pair);
    });
    stats.excluded = stats.rows - stats.valid;
    if (!checked || !stats.rows || (sale && !stats.valid && !stats.ignored))
      throw Error(source + " rỗng hoặc không có dữ liệu hợp lệ");
    if (stats.missingGR) this.warnings.push(stats.missingGR + " dòng Về dương thiếu ngày GR");
    if (source === "stock" && ![...this.locations.values()].some((l) => l.matched))
      this.warnings.push("CẢNH BÁO: KHÔNG TÌM THẤY KHO BẢO HÀNH/MUA LẠI");
    return stats;
  }
  finish() {
    const totals = quantities();
    for (const p of this.pairs.values()) {
      for (const k of sources) {
        if (this.inScope(p.sku, p.store) && (!Number.isInteger(p[k]) || p[k] < 0 || p[k] > 2e9))
          throw Error(
            "Tổng ngoài miền cho phép " + k + " " + p.sku + " / " + p.store + " = " + p[k],
          );
        totals[k] += p[k];
      }
    }
    if (this.anomalies > this.config.maxAnomalies)
      throw Error("Vượt ngưỡng lượng bất thường: " + this.anomalies);
    return totals;
  }
}
