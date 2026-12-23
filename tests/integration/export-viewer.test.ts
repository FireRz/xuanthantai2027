import ExcelJS from "exceljs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as exportViewer } from "@/app/api/export/route";
import { prisma } from "@/server/db";
import { viewerFileName } from "@/server/export/viewer-workbook";
import { listProducts } from "@/server/services/catalog";
import { viewerList } from "@/server/services/export";
import { fixture } from "./catalog-fixture";
import { resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const base = { store: null, all: false, q: "" };

it("Excel Valentine có tên file và tiêu đề theo dịp", async () => {
  const at = new Date("2027-02-14T01:00:00Z");
  expect(viewerFileName({ kind: "total" }, at, "VALENTINE")).toBe(
    "danh-sach-san-pham_valentine_tong-he-thong_20270214-0800.xlsx",
  );
  const res = await exportViewer(new Request("http://localhost/api/export?dip=valentine"));
  expect(res.headers.get("Content-Disposition")).toContain(
    'filename="danh-sach-san-pham_valentine_',
  );
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  expect(wb.getWorksheet("DanhSach")?.getCell("A1").value).toBe(
    "Danh sách sản phẩm — Valentine 2027",
  );
});

it("giữ Link ảnh ở L, thêm Bán/Tồn/% Bán đúng cửa hàng và phân biệt 0 với —", async () => {
  const {
    stores: [s1, s2],
  } = await fixture();
  const [a, b] = await prisma.product.findMany({ orderBy: { sku: "asc" }, take: 2 });
  await prisma.storeProductQty.createMany({
    data: [
      { productId: a.id, storeId: s1.id, qtySold: 2, qtyStock: 1 },
      { productId: a.id, storeId: s2.id, qtySold: 9, qtyStock: 0 },
      { productId: b.id, storeId: s1.id, qtyStock: 5 },
    ],
  });
  const res = await exportViewer(new Request(`http://localhost/api/export?store=${s1.code}&all=1`));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  const sheet = wb.getWorksheet("DanhSach")!;
  expect(["L5", "M5", "N5", "O5"].map((c) => sheet.getCell(c).value)).toEqual([
    "Link ảnh",
    "Bán",
    "Tồn",
    "% Bán",
  ]);
  expect(["M6", "N6", "O6", "O7", "O8"].map((c) => sheet.getCell(c).value)).toEqual([
    2,
    1,
    0.666,
    0,
    "—",
  ]);
  expect(sheet.getCell("O6").numFmt).toBe("0.0%");
});

describe("T11.1 — export.viewerList", () => {
  it("số dòng = số kết quả trên trang (không phân trang), cùng thứ tự", async () => {
    const fx = await fixture(); // 36 SP > 24 SP/trang
    const page = await listProducts({ ...base, limit: 1000 });
    const r = await viewerList(base);
    expect(r.items.length).toBe(36);
    expect(r.items.map((i) => i.sku)).toEqual(page.items.map((i) => i.sku));
    expect((await listProducts(base)).total).toBe(r.items.length);

    // Bộ lọc + sắp xếp giống trang
    const params = {
      ...base,
      brand: [fx.brands[0].brand.id],
      mat: [fx.mats[0].id],
      sort: "price_desc" as const,
    };
    const list = await listProducts({ ...params, limit: 1000 });
    const ex = await viewerList(params);
    expect(ex.items.length).toBe(list.total);
    expect(ex.items.map((i) => i.sku)).toEqual(list.items.map((i) => i.sku));
  });

  it("phạm vi cửa hàng: số liệu của cửa hàng, mặc định chỉ SP có số liệu dương; all=1 hiện tất cả", async () => {
    const fx = await fixture();
    const [s1, s2] = fx.stores;
    const [a, b] = await prisma.product.findMany({ orderBy: { sku: "asc" }, take: 2 });
    await prisma.storeProductQty.createMany({
      data: [
        { productId: a.id, storeId: s1.id, qtyOrdered: 5, qtyReceived: 3 },
        { productId: a.id, storeId: s2.id, qtyOrdered: 9, qtyReceived: 9 },
        { productId: b.id, storeId: s2.id, qtyOrdered: 2, qtyReceived: 0 },
      ],
    });

    const r = await viewerList({ ...base, store: s1.code });
    expect(r.scope).toMatchObject({ kind: "store", code: s1.code });
    expect(r.items.map((i) => i.sku)).toEqual([a.sku]);
    expect(r.items[0].metrics).toMatchObject({ ordered: 5, received: 3, shortage: 2 });
    expect((await listProducts({ ...base, store: s1.code })).total).toBe(r.items.length);

    const all = await viewerList({ ...base, store: s1.code, all: true });
    expect(all.items.length).toBe(36);

    const total = await viewerList(base);
    expect(total.scope).toEqual({ kind: "total" });
    expect(total.items.find((i) => i.sku === a.sku)?.metrics).toMatchObject({
      ordered: 14,
      received: 12,
    });
  });
});
