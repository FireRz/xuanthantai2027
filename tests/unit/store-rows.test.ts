import { describe, expect, it } from "vitest";
import { computeMetrics } from "@/lib/metrics";
import { storeRows, type StoreSort } from "@/lib/store-rows";

const data = [
  { code: "CH10", name: "Đà Nẵng", metrics: computeMetrics(3, 0), sold: 0, stock: 2 },
  { code: "CH2", name: "Đà Lạt", metrics: computeMetrics(3, 0), sold: 4, stock: 1 },
  { code: "CH3", name: "Huế", metrics: computeMetrics(2, 2), sold: 0, stock: 0 },
  { code: "CH1", name: "Đà Nẵng", metrics: computeMetrics(0, 0), sold: 0, stock: 0 },
];
const codes = (key: StoreSort["key"], descending = false) =>
  storeRows(data, { key, descending }, "", false, false).map((s) => s.code);
describe("bảng cửa hàng", () => {
  it("ưu tiên đã nhận hoặc bán, không sửa dữ liệu và kết hợp ba điều kiện", () => {
    expect(storeRows(data, null, "", false, false)).toEqual([data[1], data[2], data[3], data[0]]);
    expect(storeRows(data, null, "  DA ", true, true)).toEqual([data[1]]);
    expect(storeRows(data, null, "đÀ nẴng", false, false)).toEqual([data[3], data[0]]);
    expect(storeRows(data, null, "ch10", false, true)).toEqual([data[0]]);
    expect(storeRows(data, null, "huế", true, true)).toEqual([]);
    expect(data.map((s) => s.code)).toEqual(["CH10", "CH2", "CH3", "CH1"]);
  });
  it("xếp số, cùng giá trị giữ mã tăng, tỷ lệ trống xếp sau cả 0", () => {
    expect(codes("code", true)).toEqual(["CH10", "CH3", "CH2", "CH1"]);
    expect(codes("ordered", true)).toEqual(["CH2", "CH10", "CH3", "CH1"]);
    expect(codes("received")).toEqual(["CH1", "CH2", "CH10", "CH3"]);
    expect(codes("shortage")).toEqual(["CH1", "CH3", "CH2", "CH10"]);
    expect(codes("rate")).toEqual(["CH2", "CH10", "CH3", "CH1"]);
    expect(codes("rate", true)).toEqual(["CH3", "CH2", "CH10", "CH1"]);
    expect(codes("sold", true)).toEqual(["CH2", "CH1", "CH3", "CH10"]);
    expect(codes("stock", true)).toEqual(["CH10", "CH2", "CH1", "CH3"]);
    expect(codes("sellThrough")).toEqual(["CH10", "CH2", "CH1", "CH3"]);
    expect(codes("sellThrough", true)).toEqual(["CH2", "CH10", "CH1", "CH3"]);
    expect(codes("status")).toEqual(["CH2", "CH10", "CH3", "CH1"]);
  });
});
