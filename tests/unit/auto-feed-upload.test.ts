import { it, expect } from "vitest";
import ExcelJS from "exceljs";
import { checkCumulative } from "../../scripts/auto-feed/feed-client";
import { QUANTITY_COLUMNS } from "@/lib/excel-template";

async function sheet(...values: number[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("SoLuong");
  ws.addRow(QUANTITY_COLUMNS.map((c) => c.header));
  ws.addRow(["SKU", "CH", ...values]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
it("cho phép Tồn giảm, chặn từng số lũy kế giảm, chỉ miễn Bán khi đổi năm", async () => {
  const before = await sheet(5, 4, 3, 2);
  await expect(checkCumulative(before, await sheet(5, 4, 4, 1))).resolves.toBeUndefined();
  for (const values of [
    [4, 4, 3, 2],
    [5, 3, 3, 2],
    [5, 4, 2, 2],
  ])
    await expect(checkCumulative(before, await sheet(...values))).rejects.toThrow("Giảm lũy kế");
  await expect(checkCumulative(before, await sheet(5, 4, 0, 1), true)).resolves.toBeUndefined();
  await expect(checkCumulative(before, await sheet(5, 3, 0, 1), true)).rejects.toThrow("received");
});
