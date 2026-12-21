import { expect, it } from "vitest";
import { dataDate } from "@/lib/data-date";

it("ngày nghiệp vụ độc lập với giờ ghi và mốc cảnh báo theo giờ Việt Nam", () => {
  const run = { day: "2026-12-20", createdAt: new Date("2026-12-21T01:12Z") };
  const early = new Date("2026-12-21T03:29Z");
  const late = new Date("2026-12-21T03:31Z");
  expect(dataDate(run, null, early)).toEqual({ date: "20/12/2026", time: "08:12", late: false });
  expect(dataDate(run, null, late).late).toBe(true);
  expect(dataDate({ ...run, day: "2026-12-21" }, null, late).late).toBe(false);
  expect(dataDate(null, early, late)).toEqual({ date: "21/12/2026", time: "10:29", late: true });
  expect(dataDate(null, null, late).date).toBeUndefined();
});
