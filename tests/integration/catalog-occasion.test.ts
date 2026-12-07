import { afterAll, beforeEach, expect, it } from "vitest";
import { GET as productView } from "@/app/api/product-view/route";
import { parseCatalogParams } from "@/lib/catalog-params";
import { prisma } from "@/server/db";
import { getAnalyticsSummary, getGroupBreakdown } from "@/server/services/analytics";
import { listProducts } from "@/server/services/catalog";
import { getFacetCounts } from "@/server/services/catalog-facets";
import { viewerList } from "@/server/services/export";
import { getProductNeighbors } from "@/server/services/product-neighbors";
import { makeBrandTree, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

it("tách sản phẩm và số liệu theo dịp trong danh mục, phân tích và Excel", async () => {
  const { brand, line } = await makeBrandTree();
  const refs = { brandId: brand.id, productLineId: line.id };
  const tt = await prisma.product.create({ data: { ...refs, sku: "TT1" } });
  const vl = await prisma.product.create({ data: { ...refs, sku: "VL1", occasion: "VALENTINE" } });
  const store = await prisma.store.create({ data: { code: "S1", name: "Cửa hàng 1" } });
  await prisma.storeProductQty.createMany({
    data: [
      { productId: tt.id, storeId: store.id, qtyOrdered: 5 },
      { productId: vl.id, storeId: store.id, qtyOrdered: 7 },
    ],
  });

  const base = { store: null, all: false, q: "" };
  expect((await listProducts(base)).items.map((p) => p.sku)).toEqual(["TT1"]);
  const params = parseCatalogParams({ dip: "valentine" });
  expect((await listProducts(params)).items.map((p) => p.sku)).toEqual(["VL1"]);
  const facets = await getFacetCounts(params);
  expect(facets.total).toBe(1);
  expect(facets.brand).toContainEqual(expect.objectContaining({ id: brand.id, count: 1 }));
  expect(facets.store).toContainEqual(expect.objectContaining({ id: "S1", count: 1 }));
  expect((await getAnalyticsSummary(params)).ordered).toBe(7);
  expect(await getGroupBreakdown(params, "store")).toEqual([
    expect.objectContaining({ ordered: 7 }),
  ]);
  expect(await getProductNeighbors(params, "VL1")).toMatchObject({ total: 1 });
  expect(await viewerList(params)).toMatchObject({ dip: "VALENTINE", items: [{ sku: "VL1" }] });

  const wrongDip = new Request("http://localhost/api/product-view?sp=TT1&dip=valentine");
  expect((await productView(wrongDip)).status).toBe(404);
  const sameDip = new Request("http://localhost/api/product-view?sp=VL1&dip=valentine");
  expect((await productView(sameDip)).status).toBe(200);
});
