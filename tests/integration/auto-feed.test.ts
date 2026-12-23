import { createHash, randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { it, expect, beforeEach, afterEach, vi } from "vitest";
import { POST } from "@/app/api/auto-feed/route";
import { makeBrandTree, resetDb } from "./helpers";
import { prisma } from "@/server/db";
import {
  autoFeed,
  RunConflict,
  localTime,
  manifestSchema,
  requiredSources,
  rollback,
} from "@/server/services/auto-feed";
import { QUANTITY_COLUMNS } from "@/lib/excel-template";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
it("đối chiếu đúng bộ file NHẬP tại ranh giới tháng và năm", () => {
  expect(requiredSources("2027-01-01")).toEqual(requiredSources("2026-12-31"));
  expect(requiredSources("2027-01-01")).toHaveLength(27);
  expect(requiredSources("2027-01-02").slice(-2)).toEqual(["2027-01-1000", "2027-01-5000"]);
  expect(requiredSources("2026-06-01").slice(-2)).toEqual(["2026-05-1000", "2026-05-5000"]);
});
beforeEach(async () => {
  await resetDb();
  await prisma.importRun.deleteMany();
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it("xem thử, áp dụng, gửi lại, cảnh báo giảm, khôi phục và giữ sửa tay", async () => {
  const { brand, line } = await makeBrandTree();
  const p = await prisma.product.create({
    data: { sku: "ABC", name: "A", brandId: brand.id, productLineId: line.id },
  });
  const stores = await Promise.all(
    ["A", "B", "C"].map((code) => prisma.store.create({ data: { code, name: code } })),
  );
  const key = { productId: p.id, storeId: stores[0].id };
  await prisma.storeProductQty.create({ data: { ...key, qtyStock: 9 } });
  const day = localTime().slice(0, 10);
  async function make(stock: number) {
    const wb = new ExcelJS.Workbook(),
      sheet = wb.addWorksheet("SoLuong");
    sheet.addRow(QUANTITY_COLUMNS.map((c) => c.header));
    for (const s of stores) sheet.addRow(["ABC", s.code, 1, 2, 3, stock]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const m = {
      sha256,
      runId: randomUUID(),
      day,
      apply: true,
      yearRollover: false,
      pairs: 3,
      totals: { ordered: 3, received: 6, sold: 9, stock: stock * 3 },
      files: requiredSources(day).map((key) => ({
        key,
        source: key.includes("-") ? "received" : key,
        rows: 1,
        hash: sha256,
      })),
    };
    return { buffer, m: manifestSchema.parse(m) };
  }
  const { buffer, m } = await make(10);
  expect((await autoFeed(buffer, { ...m, runId: randomUUID(), apply: false })).status).toBe(
    "preview",
  );
  expect((await autoFeed(buffer, { ...m, runId: randomUUID(), files: [] })).status).toBe("blocked");
  expect(await prisma.storeProductQty.count()).toBe(1);
  const token = "a".repeat(64);
  vi.stubEnv("AUTO_FEED_TOKEN_SHA256", createHash("sha256").update(token).digest("hex"));
  function post(secret: string) {
    const form = new FormData();
    form.set("manifest", JSON.stringify(m));
    form.set("file", new Blob([new Uint8Array(buffer)]), "import.xlsx");
    return POST(
      new Request("https://example.test/api/auto-feed", {
        method: "POST",
        body: form,
        headers: {
          authorization: "Bearer " + secret,
          "x-feed-time": String(Date.now()),
          "content-length": String(buffer.length + 5000),
        },
      }),
    );
  }
  expect((await post("b".repeat(64))).status).toBe(401);
  expect(await prisma.storeProductQty.count()).toBe(1);
  expect((await post(token)).status).toBe(200);
  const run = await prisma.importRun.findUniqueOrThrow({ where: { runId: m.runId } });
  expect(run.status).toBe("applied");
  expect(await autoFeed(buffer, m)).toEqual(run);
  await expect(autoFeed(buffer, { ...m, apply: false })).rejects.toThrow(RunConflict);
  expect((await rollback(m.runId)).safe).toBe(3);
  await prisma.storeProductQty.updateMany({
    where: { storeId: stores[1].id },
    data: { qtyStock: 50 },
  });
  expect(await rollback(m.runId, "admin")).toEqual({ safe: 2, conflicts: 1 });
  expect(
    (await prisma.storeProductQty.findMany({ orderBy: { qtyStock: "asc" } })).map(
      (q) => q.qtyStock,
    ),
  ).toEqual([9, 50]);
  const small = await make(7);
  const reduced = await autoFeed(small.buffer, small.m);
  expect(reduced.status).toBe("applied");
  expect(reduced.note).toContain("Cảnh báo · Toàn hệ thống · Tồn giảm 59 → 21");
  expect(reduced.note).toContain("B · Tồn giảm 50 → 7");
  expect(await prisma.storeProductQty.count({ where: { qtyStock: 7 } })).toBe(3);
  expect(await autoFeed(small.buffer, small.m)).toEqual(reduced);
});
