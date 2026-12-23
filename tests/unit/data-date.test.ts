import { expect, it } from "vitest";
import { dataDate } from "@/lib/data-date";
import { dataDay } from "@/lib/data-day";

it.each([
  ["2026-12-23", "2026-12-22"],
  ["2027-01-01", "2026-12-31"],
  ["2027-01-02", "2027-01-01"],
  ["2026-03-01", "2026-02-28"],
  ["2028-03-01", "2028-02-29"],
])("ngày chạy %s lấy dữ liệu đến hết %s", (day, expected) => {
  expect(dataDay(day)).toBe(expected);
});

it("ngày chốt theo ngày chạy, giờ áp dụng và hạn 10:30 theo Việt Nam", () => {
  const early = new Date("2026-12-23T03:29Z"),
    late = new Date("2026-12-23T03:30Z");
  const run = { day: "2026-12-23", createdAt: new Date("2026-12-22T17:10Z") };
  expect(dataDate(run, run.createdAt, late)).toEqual({
    date: "22/12/2026",
    time: "00:10",
    updatedDate: "23/12/2026",
    late: false,
  });
  const old = { ...run, day: "2026-12-22" };
  expect(dataDate(old, null, early).late).toBe(false);
  expect(dataDate(old, null, late)).toMatchObject({ late: true, date: "21/12/2026" });
});

it("không suy diễn ngày chốt từ lần nhập tay, kể cả sau AutoFeed", () => {
  const manual = new Date("2026-12-23T04:15Z");
  const run = { day: "2026-12-23", createdAt: new Date("2026-12-23T00:50Z") };
  expect(dataDate(run, manual, manual)).toEqual({
    date: undefined,
    time: "11:15",
    updatedDate: "23/12/2026",
    late: false,
  });
  expect(dataDate(null, manual, manual)).toMatchObject({ date: undefined, late: true });
  expect(dataDate(null, null, manual).updatedDate).toBeUndefined();
});
