import { afterAll, beforeEach, expect, it } from "vitest";
import { parseCatalogParams } from "@/lib/catalog-params";
import { prisma } from "@/server/db";
import { listProducts, getFacetCounts } from "@/server/services/catalog";
import {
  getAnalyticsSummary,
  getGroupBreakdown,
  getTopProducts,
} from "@/server/services/analytics";
import { getProductNeighbors } from "@/server/services/product-neighbors";
import { viewerList } from "@/server/services/export";
import { makeBrandTree, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

it.each([true, false])(
  "Lọc từng chỉ tiêu theo cửa hàng và khu vực, hiện bán = %s",
  async (showSales) => {
    const { brand, line } = await makeBrandTree();
    const store = await prisma.store.create({ data: { name: "Một", code: "S1", region: "A" } });
    const rows = [{ qtyOrdered: 1 }, { qtyReceived: 2 }, { qtyStock: 3 }, { qtySold: 4 }, {}, null];
    for (const [i, qty] of rows.entries()) {
      const p = await prisma.product.create({
        data: { sku: "SKU00" + i, brandId: brand.id, productLineId: line.id },
      });
      if (qty)
        await prisma.storeProductQty.create({
          data: { storeId: store.id, productId: p.id, ...qty },
        });
    }
    for (const scope of [{ store: "S1" }, { kv: "A" }])
      for (const defaultAll of [false, true])
        for (const all of [false, true]) {
          const params = {
            ...parseCatalogParams(
              { ...scope, all: all === defaultAll ? undefined : all ? "1" : "0" },
              { photo: true, view: "grid", all: defaultAll },
            ),
            showSales,
          };
          const count = showSales ? 4 : 3;
          const skus = rows.map((_, i) => "SKU00" + i).slice(0, all ? 6 : count);
          const list = await listProducts(params);
          expect(list.items.map((p) => p.sku)).toEqual(skus);
          expect(list.total).toBe(skus.length);
          expect((await viewerList(params)).items.map((p) => p.sku)).toEqual(skus);
          const facets = await getFacetCounts(params);
          expect(facets.total).toBe(skus.length);
          expect(facets.brand[0].count).toBe(skus.length);
          expect(facets.store[0].count).toBe(count);
          expect(await getProductNeighbors(params, "SKU002")).toMatchObject({
            total: skus.length,
            next: skus[3] ?? null,
          });
          expect(await getAnalyticsSummary(params)).toMatchObject({
            products: skus.length,
            ordered: 1,
            received: 2,
            stock: 3,
          });
          for (const dim of ["store", "kv", "brand"] as const)
            expect((await getGroupBreakdown(params, dim))[0].products).toBe(
              dim === "brand" ? skus.length : count,
            );
          if (showSales)
            expect((await getTopProducts(params, "sold")).map((p) => p.sku)).toEqual(["SKU003"]);
        }
  },
);
