import { expect, it } from "vitest";
import { occasionHref } from "@/components/catalog/occasion-tabs";
import { parseCatalogParams, buildCatalogQuery, scopedAll } from "@/lib/catalog-params";

it("đổi dịp giữ phạm vi, kiểu xem và sắp xếp, đồng thời bỏ bộ lọc sản phẩm", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const params = parseCatalogParams({
    kv: "2",
    store: "S1",
    all: "1",
    view: "list",
    sort: "price_desc",
    xem: "hinh",
    q: "AB",
    brand: id,
    line: id,
    col: "none",
    mat: id,
    typ: id,
    pr: id,
    sp: "X1",
    n: "48",
  });
  expect(occasionHref(params, "VALENTINE")).toBe(
    "/?kv=2&store=S1&all=1&sort=price_desc&view=list&dip=valentine",
  );
});

it("bỏ tham số dịp khi quay về Xuân Thần Tài", () => {
  expect(occasionHref(parseCatalogParams({ dip: "valentine" }), "THAN_TAI")).toBe("/");
});

it("giữ chiều so sánh khi đổi dịp trên trang phân tích", () => {
  expect(occasionHref(parseCatalogParams({}), "VALENTINE", "/phan-tich", "nhom=line")).toBe(
    "/phan-tich?dip=valentine&nhom=line",
  );
});

for (const photo of [false, true])
  for (const view of ["grid", "list"] as const)
    for (const all of [false, true])
      it(`mặc định photo=${photo}, view=${view}, all=${all}: giữ lựa chọn khi điều hướng`, () => {
        const defaults = { photo, view, all };
        expect(
          parseCatalogParams({ xem: "?", view: "?", all: "?", store: "S1" }, defaults),
        ).toMatchObject(defaults);
        const total = parseCatalogParams({ all: "1" }, defaults);
        expect(total.all).toBe(false);
        expect(scopedAll(total)).toBe(all);
        expect(buildCatalogQuery(total)).toBe("");
        for (const scope of [{ store: "S1" }, { kv: "2" }])
          for (const xem of ["hinh", "so"])
            for (const layout of ["grid", "list"])
              for (const flag of ["1", "0"]) {
                const state = parseCatalogParams(
                  { ...scope, xem, view: layout, all: flag },
                  defaults,
                );
                expect(scopedAll(state)).toBe(flag === "1");
                for (const url of [
                  occasionHref(state, "VALENTINE"),
                  "/" + buildCatalogQuery({ ...state, sp: "AK0001" }),
                  "/" + buildCatalogQuery({ ...state, n: 48 }),
                ]) {
                  const query = new URL(url, "https://local.test").searchParams;
                  expect(query.get("xem")).toBe(photo === (xem === "hinh") ? null : xem);
                  expect(query.get("view")).toBe(view === layout ? null : layout);
                  expect(query.get("all")).toBe(all === (flag === "1") ? null : flag);
                  expect(parseCatalogParams(Object.fromEntries(query), defaults)).toMatchObject({
                    ...scope,
                    photo: xem === "hinh",
                    view: layout,
                    all: flag === "1",
                  });
                }
              }
      });
