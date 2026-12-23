import { afterEach, beforeEach, expect, it } from "vitest";
import {
  mkdtemp,
  mkdir,
  rm,
  copyFile,
  readFile,
  writeFile,
  utimes,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { LIST_COLUMNS, PRODUCT_COLUMNS, QUANTITY_COLUMNS } from "@/lib/excel-template";
import { defaults, headers, type Source } from "../../scripts/auto-feed/aggregate";
import { run } from "../../scripts/auto-feed/export";
import { blockingReason, includedSource } from "../../scripts/auto-feed/feed-client";
import {
  receiptKey,
  localDay,
  discover,
  freshness,
  type Input,
} from "../../scripts/auto-feed/sources";
import { readWorkbook } from "@/server/import/read-workbook";
import { analyzeImport } from "@/server/import/analyze";

const now = Date.parse("2026-01-15T17:15:00Z");
const sku = "00123456789AB",
  material = sku.toLowerCase() + "X123";
let root: string, c: typeof defaults;
const file = (name: string) => join(root, name);
const receipt = (group: string) => file("36. NHẬP " + group + " 01.01.2026.XLSX");
const sales = () => file("2026.xlsm");
type Cells = Record<string, string | number>;
async function make(path: string, key: Source, rows: Cells[], year = 2026) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Sheet1");
  if (key === "sold") {
    sheet.addRow(["Year", year]);
    sheet.addRow(["Month", "(All)"]);
    sheet.getCell("A4").value = "Values";
  }
  for (const cells of [headers[key], ...rows]) {
    const row = sheet.addRow([]);
    for (const [k, v] of Object.entries(cells)) row.getCell(k).value = v;
  }
  await book.xlsx.writeFile(path);
  await utimes(path, now / 1000, now / 1000);
}
const sale = { A: "12/01/2026", B: "0012", C: "10", E: "PRIVATE", M: material, P: 6 };
async function fixtures() {
  await make(c.orderFile, "ordered", [
    { D: material, E: "0012", F: 3 },
    { D: sku + "....", E: "0012", F: 2 },
    { D: "Z".repeat(17), E: 45, F: 1 },
    { D: "=BAD", E: 45, F: 7 },
    { D: "=BAD", E: 45, F: 8 },
    { D: "X".repeat(17), E: 45, F: 0 },
  ]);
  for (const group of ["1000", "5000"])
    await make(receipt(group), "received", [
      { D: material, E: "0012", F: 99, G: 88, H: 2, K: "15/01/2026" },
    ]);
  await make(sales(), "sold", [
    sale,
    { ...sale, C: "20", P: -2 },
    { A: "Grand Total", P: 999 },
    { ...sale, M: material + "X", P: 1.5 },
  ]);
  const st = { A: "ZF01", C: "01", D: "Kho", E: material, J: "0012", K: 1, L: 2, M: 3, N: 50 };
  await make(c.stockFile, "stock", [
    st,
    { ...st, A: "ZT01" },
    { ...st, A: "ZF02" },
    { ...st, C: "02", D: "BẢO-HÀNH" },
    { ...st, C: "03", D: "mua lai" },
  ]);
}
async function admin(skus: string[], stores: string[], pairs: string[][] = []) {
  const book = new ExcelJS.Workbook();
  const products = book.addWorksheet("SanPham");
  products.addRow(PRODUCT_COLUMNS.map((c) => c.header));
  for (const code of skus) products.addRow([code]);
  const q = book.addWorksheet("SoLuong");
  q.addRow(QUANTITY_COLUMNS.map((c) => c.header));
  for (const pair of pairs) q.addRow([...pair, 1, 2, 3, 4]);
  book.addWorksheet("HuongDan");
  const lists = book.addWorksheet("DanhMuc", { state: "hidden" });
  lists.addRow(LIST_COLUMNS.map((c) => c.header));
  for (const code of stores) lists.addRow([]).getCell("G").value = code;
  await book.xlsx.writeFile(c.webExportPath);
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "auto-feed-"));
  c = {
    ...defaults,
    webExportPath: file("web.xlsx"),
    orderFile: file("order.xlsx"),
    stockFile: file("stock.xlsx"),
    receiptDir: root,
    saleDir: root,
    out: file("out"),
    maxAnomalies: 1,
  };
  await admin([sku, "Z".repeat(13)], ["0012", "45"]);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const execute = (dry = false) =>
  run(c, dry, now, async (ms) => {
    expect(ms).toBe(60000);
  });
it("ghi 0 cho cặp web và lần thành công trước, bỏ SKU ẩn, giữ mốc khi chạy thử", async () => {
  await fixtures();
  const z = "Z".repeat(13);
  await admin([sku, z], ["0012", "45"], [[sku, "99"]]);
  await utimes(c.webExportPath, now / 1000 - 15 * 86400, now / 1000 - 15 * 86400);
  const first = await execute();
  expect(first.error).toBe("");
  expect(first.warnings.join(" ")).toContain("14 ngày");
  expect(first.catalogSummary?.zeroPairs).toBe(1);
  expect(first.exportedPairs).toContainEqual([sku, "99"]);
  await make(c.orderFile, "ordered", [{ D: material, E: "0012", F: 1 }]);
  await admin([sku], ["0012", "45"], [[z, "45"]]);
  const trial = await execute(true);
  expect(trial.exportedPairs).toEqual([[sku, "0012"]]);
  await admin([sku, z], ["0012", "45"], [[sku, "99"]]);
  const second = await execute();
  expect(second.error).toBe("");
  expect(second.catalogSummary?.zeroPairs).toBe(2);
  const data = await readWorkbook(await readFile(join(c.out, "latest.xlsx")));
  const zero = { ordered: "0", received: "0", sold: "0", stock: "0" };
  expect(data.quantities?.rows.map((r) => r.cells)).toEqual(
    expect.arrayContaining([
      { sku: z, store: "45", ...zero },
      { sku, store: "99", ...zero },
    ]),
  );
  await admin([sku], ["0012", "45"]);
  expect((await execute()).exportedPairs).toEqual([[sku, "0012"]]);
});
it("cộng biến thể theo 13 và xuất đúng mã 17, giữ latest khi xung đột 13/17", async () => {
  await fixtures();
  const full = material.toUpperCase();
  await admin([full, "Z".repeat(13)], ["0012", "45"]);
  const first = await execute();
  expect(first.error).toBe("");
  expect(first.exportedPairs).toContainEqual([full, "0012"]);
  expect(first.totals?.ordered).toBe(6);
  await admin([full, sku + ".000"], ["0012"]);
  expect((await execute()).error).toContain("Xung đột tiền tố");
  await admin([sku, full], ["0012"]);
  expect((await execute()).error).toContain("Xung đột tiền tố");
  expect(await readFile(join(c.out, "latest-report.md"), "utf8")).toContain(first.runId);
});
it("tách DC khỏi mã lạ và cả dòng 0 từ web, gộp lượng theo plant", async () => {
  await fixtures();
  await admin([sku], ["0012"], [[sku, "1011"]]);
  await make(c.orderFile, "ordered", [
    { D: material, E: 1011, F: 3 },
    { D: material, E: "1011.0", F: 4 },
    { D: material, E: "88", F: 1 },
    { D: material, E: "1226", F: 1 },
    { D: "Y".repeat(17), E: "0012", F: 9 },
  ]);
  await make(receipt("1000"), "received", [{ D: material, E: "1011", H: 5, K: "15/01/2026" }]);
  await make(sales(), "sold", [sale, { ...sale, B: "1011", P: -2 }]);
  await make(c.stockFile, "stock", [
    { A: "ZF01", C: "01", D: "Kho", E: material, J: "1011", K: 1, L: 2, M: 3 },
  ]);
  const result = await execute(true);
  expect(result.error).toBe("");
  expect(result.ignoredPlants.plants["1011"]).toEqual({
    rows: 5,
    ordered: 7,
    received: 5,
    sold: -2,
    stock: 6,
  });
  expect(result.exportedPairs).toEqual([[sku, "0012"]]);
  expect(await readFile(join(result.dir, "report.md"), "utf8")).toContain(
    "|1011|Kho DC|5|7|5|-2|6|",
  );
  const unknown = await readFile(join(result.dir, "unmatched.csv"), "utf8");
  expect(unknown).toContain('"88"');
  expect(unknown).not.toMatch(/1011|1226|YYYY/);
  expect(await readFile(join(result.dir, "unknown-skus.csv"), "utf8")).toContain("Y".repeat(13));
});
it("loại BH Nhận/Trả, cảnh báo lượng âm ngoài phạm vi nhưng vẫn chặn mã trong danh mục", async () => {
  await fixtures();
  const st = { A: "ZF01", C: "01", D: "Kho", E: material, J: "0012", K: 0, L: 0, M: -1 };
  await make(c.stockFile, "stock", [
    { ...st, E: "V".repeat(17) },
    { ...st, D: "Bạc TTBH", M: 5 },
    { ...st, D: "Kho BH (Nhận) Style", M: 2 },
    { ...st, D: "BH (Trả) Style", M: 3 },
  ]);
  const result = await execute(true);
  expect(result.error).toBe("");
  expect(result.warnings.join(" ")).toContain("ngoài danh mục");
  expect(result.totals?.stock).toBe(0);
  await make(c.stockFile, "stock", [st]);
  expect((await execute(true)).error).toMatch(/ngoài miền/);
});
it("plant lạ có số dòng và lượng đã gộp", async () => {
  await fixtures();
  await make(c.orderFile, "ordered", [
    { D: material, E: "0099", F: 2 },
    { D: material, E: "0099", F: 3 },
  ]);
  const result = await execute(true);
  expect(await readFile(join(result.dir, "unmatched.csv"), "utf8")).toContain(
    '"0099",5,0,0,0,0,1,2,5',
  );
});
it("lọc mã chính xác từ SanPham và DanhMuc, báo cửa hàng vắng, chặn sai mẫu", async () => {
  await fixtures();
  await admin([sku, "Z".repeat(17)], ["0012", "99"]);
  const result = await execute(true);
  expect(result.error).toBe("");
  // Cả hai mã tại plant 45 đều cần rà, kể cả dòng có lượng 0.
  expect(result.catalogSummary).toMatchObject({ absent: ["99"], unmatched: 2 });
  expect(result.beforeFilter?.ordered).toBe(6);
  expect(result.totals?.ordered).toBe(5);
  expect(result.pairs).toBe(1);
  expect(await readFile(join(result.dir, "unmatched.csv"), "utf8")).toContain("Z".repeat(13));
  await admin([], ["0012"]);
  expect((await execute()).error).toMatch(/trống/);
  await copyFile(c.orderFile, c.webExportPath);
  expect((await execute()).error).toMatch(/Sai mẫu/);
});
it("gộp đúng khóa, kiểm tra web, bỏ bản trùng, xuất nguyên tử và giữ latest khi lỗi", async () => {
  await fixtures();
  const archive = file("NHẬP_NO update");
  await mkdir(archive);
  await writeFile(join(archive, "22.NHẬP 01.11.2024-30.11.2024 13 TỈNH.XLSX"), "ignored");
  await writeFile(join(archive, "35.NHẬP 1000 01.12.2025-31.12.2025.XLSX"), "ignored");
  const duplicate = join(archive, "55.NHẬP 1000 01.01.2026.xlsx");
  await copyFile(receipt("1000"), duplicate);
  const result = await execute();
  expect(result.error).toBe("");
  expect(result.files.some((f) => f.skip === "Trùng SHA-256")).toBe(true);
  expect(result.totals).toEqual({ ordered: 6, received: 4, sold: 4, stock: 12 });
  expect(result.locations.map((l) => l.excluded)).toEqual([false, true, true]);
  const latest = join(c.out, "latest.xlsx");
  const bytes = await readFile(latest);
  const data = await readWorkbook(bytes);
  expect(data.quantities?.rows.map((r) => r.cells)).toEqual([
    { sku, store: "0012", ordered: "5", received: "4", sold: "4", stock: "12" },
    { sku: "Z".repeat(13), store: "45", ordered: "1", received: "0", sold: "0", stock: "0" },
  ]);
  expect(
    analyzeImport(data, {
      brands: [],
      lines: [],
      collections: [],
      materials: [],
      productTypes: [],
      priceRanges: [],
      products: [],
      stores: [],
      quantities: [],
    }).summary.errors,
  ).toBe(4);
  expect(await readFile(join(result.dir, "can-duyet.csv"), "utf8")).toContain('"\'=BAD",2,15');
  expect(await readFile(join(result.dir, "manifest.json"), "utf8")).not.toContain("PRIVATE");

  const trial = await execute(true);
  expect(trial.error).toBe("");
  expect(trial.totals?.stock).toBe(12);
  expect(trial.locations.map((l) => l.excluded)).toEqual([false, true, true]);
  expect(await readFile(join(c.out, "latest-report.md"), "utf8")).toContain(result.runId);
  await writeFile(duplicate, "other");
  expect((await execute()).error).toMatch(/SHA-256/);
  expect((await readFile(latest)).equals(bytes)).toBe(true);
  expect((await readdir(join(c.out, localDay(now)))).every((n) => !n.startsWith("."))).toBe(true);
});
it("chặn file đang thay đổi và biến thể NHẬP chưa duyệt", async () => {
  await fixtures();
  const result = await run(c, false, now, async () => {
    await writeFile(c.orderFile, "changed");
  });
  expect(result.error).toMatch(/đang thay đổi/);
  await writeFile(file("36.NHẬP 1000 01.01.2026 copy.xlsx"), "unapproved");
  expect((await execute()).error).toMatch(/tên lạ/);
  expect(await readdir(c.out)).not.toContain("latest.xlsx");
});
it("chặn tổng âm, lẻ, vượt giới hạn và ngày Bán sai", async () => {
  await fixtures();
  for (const P of [-1, 0.5, 2000000001]) {
    await make(sales(), "sold", [{ ...sale, P }]);
    expect((await execute()).error).toMatch(/ngoài miền/);
  }
  await make(sales(), "sold", [{ ...sale, A: "17/01/2026" }]);
  expect((await execute()).error).toMatch(/ngày/);
});
it("chặn Bán rỗng, sai kỳ hoặc âm quá ngưỡng", async () => {
  await fixtures();
  c.maxAnomalies = 0;
  expect((await execute()).error).toMatch(/ngưỡng/);
  await make(sales(), "sold", [sale], 2025);
  expect((await execute()).error).toMatch(/Year/);
  await make(sales(), "sold", []);
  expect((await execute()).error).toMatch(/rỗng/);
  await rm(sales());
  expect((await execute()).error).toMatch(/2026.xlsm/);
});
it("qua năm vẫn yêu cầu đủ Về và đổi tên file Bán", async () => {
  expect(receiptKey("1.NHẬP 5000 01.12.2026.XLSX".normalize("NFD"))).toBe("2026-12-5000");
  expect(receiptKey("1.NHẬP 1000 01.13.2026.xlsx")).toBeNull();
  const files: Input[] = [];
  await expect(discover(c, "2027-01-02", files)).rejects.toThrow(
    /2026-06-5000.*2027-01-1000,2027-01-5000/,
  );
  expect(files.find((f) => f.source === "sold")?.path).toBe(file("2027.xlsm"));
});
async function receiptsThrough(month: number) {
  for (let m = 2; m <= month; m++)
    for (const group of ["1000", "5000"])
      await copyFile(
        receipt(group),
        file(`1.NHẬP ${group} 01.${String(m).padStart(2, "0")}.2026.xlsx`),
      );
}
it.each([
  ["2027-01-01", 2026, "31/12/2026"],
  ["2027-01-02", 2027, "01/01/2027"],
] as const)(
  "ngày %s chọn Bán và Về theo hôm qua, ghi log theo hôm nay",
  async (day, year, date) => {
    const at = Date.parse(day + "T07:50:00+07:00");
    await fixtures();
    await receiptsThrough(12);
    if (year === 2027) {
      await rm(sales());
      for (const group of ["1000", "5000"])
        await copyFile(receipt(group), file(`1.NHẬP ${group} 01.01.2027.xlsx`));
    }
    const path = file(year + ".xlsm");
    await make(path, "sold", [{ ...sale, A: date }], year);
    for (const f of [path, c.stockFile]) await utimes(f, at / 1000, at / 1000);
    const result = await run(c, true, at, async () => {});
    expect(result.error).toBe("");
    expect(result.totals?.sold).toBe(6);
    expect(result.totals?.received).toBe(year === 2026 ? 48 : 52);
    expect(result.dir).toBe(join(c.out, day, result.runId));
    expect(JSON.parse(await readFile(join(result.dir, "manifest.json"), "utf8")).day).toBe(day);
    expect(await readFile(join(c.out, day + ".jsonl"), "utf8")).toContain(result.runId);
    expect(await readFile(join(result.dir, "report.md"), "utf8")).toContain("Bán năm " + year);
  },
);
it("chỉ yêu cầu NHẬP tháng 6 từ ngày 02, giữ cùng kỳ giữa tháng", async () => {
  await fixtures();
  await receiptsThrough(5);
  await discover(c, "2026-06-01", []);
  await copyFile(receipt("1000"), file("1.NHẬP 1000 01.06.2026.xlsx"));
  const files: Input[] = [];
  await discover(c, "2026-06-01", files);
  expect(files.find((f) => f.key === "2026-06-1000")?.skip).toBe("Ngoài kỳ");
  expect(files.filter(includedSource).map((f) => f.key)).not.toContain("2026-06-1000");
  expect(files.filter(includedSource).map((f) => f.key)).toContain("2026-05-1000");
  for (const day of ["2026-06-02", "2026-06-15"]) {
    const warnings: string[] = [];
    await expect(discover(c, day, [], warnings)).rejects.toThrow(/2026-06-5000/);
    expect(warnings).toEqual(["Thiếu file NHẬP tháng hiện tại: 2026-06-5000"]);
  }
});
it("cảnh báo NHẬP cũ theo tháng của hôm qua ở UTC+7", () => {
  const f: Input = { source: "received", path: "test", key: "2026-05-1000", mtime: "2026-05-01" };
  expect(freshness(f, Date.parse("2026-06-01T07:50:00+07:00"), c)).toMatch(/File cũ/);
  expect(freshness(f, Date.parse("2026-06-02T00:01:00+07:00"), c)).toBeUndefined();
});
it("tươi dữ liệu theo UTC+7", () => {
  expect(localDay(now)).toBe("2026-01-16");
  const input = { path: "test", key: "2026-01-1000", mtime: new Date(now - 3600000).toISOString() };
  expect(() => freshness({ ...input, source: "stock" }, now, c)).toThrow();
  expect(() => freshness({ ...input, source: "sold" }, now, c)).toThrow();
  expect(freshness({ ...input, source: "ordered" }, now, c)).toBeUndefined();
  expect(
    freshness({ ...input, source: "received", key: "2025-12-5000" }, now + 2 * 86400000, c),
  ).toBeUndefined();
  for (const source of ["ordered", "received"] as const) {
    const f = { ...input, source };
    const limit = Date.parse(f.mtime) + 4 * 86400000;
    expect(freshness(f, limit, c)).toBeUndefined();
    const warning = freshness(f, limit + 1, c);
    expect(warning).toMatch(/File cũ/);
    expect(blockingReason({ warnings: [warning!] }, true)).toBeUndefined();
  }
  expect(blockingReason({ warnings: ["File cũ: test", "CẢNH BÁO: thiếu kho"] }, true)).toContain(
    "thiếu kho",
  );
  expect(blockingReason({ error: "thiếu NHẬP" }, true)).toBeTruthy();
  expect(blockingReason({ catalogSummary: { unmatched: 2 } }, true)).toContain("2 cặp");
});

it("cảnh báo riêng tháng hiện tại bị thiếu", async () => {
  await fixtures();
  await rm(receipt("5000"));
  const r = await execute();
  expect(r.warnings.join(" ")).toContain("Thiếu file NHẬP tháng hiện tại: 2026-01-5000");
  expect(r.error).toContain("thiếu");
});
