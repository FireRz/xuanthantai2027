import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  LIST_COLUMNS,
  PRODUCT_COLUMNS,
  QUANTITY_COLUMNS,
  SHEET_PRODUCTS,
  SHEET_QUANTITIES,
  SHEET_GUIDE,
  SHEET_LISTS,
  normalizeCode,
} from "@/lib/excel-template";

export async function readCatalog(path: string) {
  const bytes = await readFile(path);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  function sheet(name: string, columns: readonly { header: string }[]) {
    const s = wb.getWorksheet(name);
    if (!s || columns.some((c, i) => s.getRow(1).getCell(i + 1).value !== c.header))
      throw Error("Sai mẫu xuất Quản trị tại " + name);
    return s;
  }
  const products = sheet(SHEET_PRODUCTS, PRODUCT_COLUMNS);
  const quantities = sheet(SHEET_QUANTITIES, QUANTITY_COLUMNS);
  sheet(SHEET_GUIDE, []);
  const lists = sheet(SHEET_LISTS, LIST_COLUMNS);
  function codes(s: ExcelJS.Worksheet, column: number) {
    const set = new Set<string>();
    s.getColumn(column).eachCell((cell, n) => {
      if (n === 1 || cell.value === "" || cell.value === null) return;
      if (typeof cell.value !== "string")
        throw Error("Mã phải là văn bản tại " + s.name + " " + cell.address);
      const code = normalizeCode(cell.value);
      if (!code || set.has(code)) throw Error("Mã trống/trùng tại " + s.name + " " + cell.address);
      set.add(code);
    });
    if (!set.size && s === products) throw Error("Danh mục trống tại " + s.name);
    return set;
  }
  const skus = codes(products, PRODUCT_COLUMNS.findIndex((c) => c.key === "sku") + 1);
  const stores = codes(lists, LIST_COLUMNS.findIndex((c) => c.key === "store") + 1);
  const skuByPrefix = new Map<string, string>();
  for (const sku of skus) {
    const key = sku.slice(0, 13);
    const other = skuByPrefix.get(key);
    if (other) throw Error("Xung đột tiền tố SKU: " + other + " / " + sku);
    skuByPrefix.set(key, sku);
  }
  const pairs: { sku: string; store: string }[] = [];
  quantities.eachRow((row, n) => {
    if (n === 1) return;
    const a = row.getCell(1).value,
      b = row.getCell(2).value;
    if (typeof a !== "string" || typeof b !== "string" || !a.trim() || !b.trim())
      throw Error("Sai mã SoLuong dòng " + n);
    const sku = normalizeCode(a),
      store = normalizeCode(b);
    stores.add(store);
    if (skus.has(sku)) pairs.push({ sku, store });
  });
  if (!stores.size) throw Error("Danh mục cửa hàng trống");
  return {
    skus,
    skuByPrefix,
    stores,
    pairs,
    hash: createHash("sha256").update(bytes).digest("hex"),
  };
}
