import { expect, it } from "vitest";
import { occasionHref } from "@/components/catalog/occasion-tabs";
import { parseCatalogParams } from "@/lib/catalog-params";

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
    "/?kv=2&store=S1&all=1&sort=price_desc&view=list&xem=hinh&dip=valentine",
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
