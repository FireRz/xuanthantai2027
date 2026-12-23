import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { z } from "zod";
import { dataDay } from "@/lib/data-day";
import { normalizeCode } from "@/lib/excel-template";
import { prisma } from "@/server/db";
import { analyzeImport, type RefQuantity } from "@/server/import/analyze";
import { readWorkbook } from "@/server/import/read-workbook";
import { loadReference } from "./import";
import { IMPORT_LOCK, writeQuantities } from "./import-apply";
import type { Prisma } from "@prisma/client";

const keys = ["ordered", "received", "sold", "stock"] as const;
const names = ["Đặt", "Về", "Bán", "Tồn", "Số cặp"];
const values = (q: RefQuantity) => keys.map((k) => q[k]);
const pair = (q: { productId: string; storeId: string }) => q.productId + "|" + q.storeId;
export const localTime = () => new Date(Date.now() + 7 * 3600000).toISOString();
const sha = z.string().regex(/^[a-f0-9]{64}$/);
export const manifestSchema = z.strictObject({
  runId: z.uuid(),
  day: z.iso.date(),
  apply: z.boolean(),
  yearRollover: z.boolean().default(false),
  sha256: sha,
  pairs: z.int().positive(),
  totals: z.object({ ordered: z.int(), received: z.int(), sold: z.int(), stock: z.int() }),
  files: z
    .array(
      z.object({ key: z.string(), source: z.string(), hash: sha, rows: z.int().nonnegative() }),
    )
    .max(500)
    .default([]),
});
type Manifest = z.infer<typeof manifestSchema>;
export function requiredSources(runDay: string) {
  const day = dataDay(runDay);
  const result = ["ordered", "stock", "sold"];
  for (let i = 0; i < (Number(day.slice(0, 4)) - 2026) * 12 + Number(day.slice(5, 7)); i++) {
    for (const group of ["1000", "5000"])
      result.push(
        Math.floor(i / 12) + 2026 + "-" + String((i % 12) + 1).padStart(2, "0") + "-" + group,
      );
  }
  return result;
}
function summarize(rows: RefQuantity[]) {
  const map = new Map<string, number[]>();
  for (const q of rows)
    for (const id of ["", q.storeId]) {
      const totals = map.get(id) ?? [0, 0, 0, 0, 0];
      values(q).forEach((v, i) => (totals[i] += v));
      totals[4]++;
      map.set(id, totals);
    }
  return map;
}
export function drops(
  old: RefQuantity[],
  next: RefQuantity[],
  rollover: boolean,
  stores = new Map<string, string>(),
) {
  const after = summarize(next),
    issues: string[] = [];
  for (const [id, before] of summarize(old)) {
    const totals = after.get(id);
    const label = id ? (stores.get(id) ?? id) : "Toàn hệ thống";
    if (!totals) {
      issues.push(label + " thiếu dữ liệu · Số cặp " + before[4] + " → 0 (giữ số cũ)");
      continue;
    }
    before.forEach((n, i) => {
      if (!(rollover && i === 2) && totals[i] * 10 < n * (id ? 8 : 9))
        issues.push(label + " · " + names[i] + " giảm " + n + " → " + totals[i]);
    });
  }
  return issues;
}
async function checkArchive(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);
  let size = 0;
  if (Object.keys(zip.files).length > 50) throw Error("zip");
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    if (!/\.(xml|rels)$/i.test(entry.name) || /externalLinks/i.test(entry.name)) throw Error("zip");
    const chunks: Buffer[] = [];
    for await (const chunk of new Readable().wrap(entry.nodeStream())) {
      size += chunk.length;
      if (size > 16_000_000) throw Error("size");
      chunks.push(Buffer.from(chunk));
    }
    if (
      /TargetMode\s*=\s*['"]External|<!DOCTYPE|<mergeCell\b|<f[ >]/i.test(
        Buffer.concat(chunks).toString(),
      )
    )
      throw Error("xml");
  }
}
async function lock(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${IMPORT_LOCK})`;
  await tx.$executeRaw`LOCK TABLE store_product_qty IN SHARE ROW EXCLUSIVE MODE`;
}
export class FeedLimited extends Error {}
export class RunConflict extends Error {}
export async function autoFeed(buffer: Buffer, m: Manifest) {
  if (createHash("sha256").update(buffer).digest("hex") !== m.sha256) throw Error("hash");
  const hash = createHash("sha256").update(JSON.stringify(m)).digest("hex");
  const where = { runId: m.runId };
  await checkArchive(buffer);
  const file = await readWorkbook(buffer, true);
  return prisma.$transaction(
    async (tx) => {
      await lock(tx);
      const existing = await tx.importRun.findUnique({ where });
      if (existing) {
        if (existing.hash !== hash) throw new RunConflict();
        return existing;
      }
      if (
        (await tx.importRun.count({
          where: { createdAt: { gte: new Date(Date.now() - 60000) } },
        })) >= 10
      )
        throw new FeedLimited();
      const issues: string[] = [];
      const today = localTime().slice(0, 10);
      if (m.day !== today) issues.push("Sai ngày");
      const expected = requiredSources(today);
      if (
        m.files.length !== expected.length ||
        expected.some(
          (key) =>
            !m.files.some(
              (f) =>
                f.key === key && f.source === (key.includes("-") ? "received" : key) && f.rows > 0,
            ),
        )
      )
        issues.push("Thiếu hoặc sai nguồn");
      const ref = await loadReference(file, tx);
      const analysis = analyzeImport(file, ref);
      if (analysis.summary.errors) issues.push("Lỗi nhập Excel: " + analysis.summary.errors);
      const products = new Map(ref.products.map((p) => [normalizeCode(p.sku), p.id]));
      const stores = new Map(ref.stores.map((s) => [normalizeCode(s.code), s.id]));
      const rows: RefQuantity[] = [];
      for (const { cells: c } of file.quantities?.rows ?? []) {
        const productId = products.get(normalizeCode(c.sku ?? "")),
          storeId = stores.get(normalizeCode(c.store ?? ""));
        if (!productId || !storeId || keys.some((k) => !/^\d+$/.test(c[k] ?? ""))) {
          issues.push("Thiếu mã hoặc số lượng");
          break;
        }
        rows.push({
          productId,
          storeId,
          ordered: Number(c.ordered),
          received: Number(c.received),
          sold: Number(c.sold),
          stock: Number(c.stock),
        });
      }
      const totals = summarize(rows).get("");
      if (rows.length !== m.pairs || keys.some((k, i) => m.totals[k] !== totals?.[i]))
        issues.push("Sai tổng hoặc số cặp");
      const old = (await tx.storeProductQty.findMany()).map((q) => ({
        productId: q.productId,
        storeId: q.storeId,
        ordered: q.qtyOrdered,
        received: q.qtyReceived,
        sold: q.qtySold,
        stock: q.qtyStock,
      }));
      const last = await tx.importRun.findFirst({
        where: { status: "applied" },
        orderBy: { createdAt: "desc" },
      });
      const rollover =
        m.yearRollover &&
        !!last &&
        Number(dataDay(last.day).slice(0, 4)) === Number(dataDay(today).slice(0, 4)) - 1;
      // Chỉ so sánh khi đã đọc đủ file. Không báo giảm giả từ các dòng lỗi.
      const warnings = issues.length
        ? []
        : drops(old, rows, rollover, new Map(ref.stores.map((s) => [s.id, s.code])));
      const previous = new Map(old.map((q) => [pair(q), q]));
      const changed = rows.filter((q) => {
        const prev = previous.get(pair(q));
        return !prev || keys.some((k) => prev[k] !== q[k]);
      });
      const status = issues.length ? "blocked" : m.apply ? "applied" : "preview";
      const run = await tx.importRun.create({
        data: {
          ...where,
          hash,
          status,
          day: m.day,
          pairs: rows.length,
          delta: changed.length,
          note: issues.length
            ? issues.join(" · ")
            : warnings.map((w) => "Cảnh báo · " + w).join("\n"),
        },
      });
      if (status === "applied" && changed.length) {
        await writeQuantities(tx, changed);
        const [stamp] = await tx.$queryRaw<
          { version: Date }[]
        >`SELECT now()::timestamp(3) AS version`;
        await tx.importRunChange.createMany({
          data: changed.map((q) => {
            const prev = previous.get(pair(q));
            return {
              ...where,
              productId: q.productId,
              storeId: q.storeId,
              before: prev ? values(prev) : [],
              after: values(q),
              version: stamp.version,
            };
          }),
        });
      }
      return run;
    },
    { timeout: 60000 },
  );
}
export async function rollback(runId: string, actor?: string) {
  return prisma.$transaction(
    async (tx) => {
      await lock(tx);
      const run = await tx.importRun.findFirstOrThrow({
        where: { runId, status: "applied" },
        include: { changes: true },
      });
      const current = new Map((await tx.storeProductQty.findMany()).map((q) => [pair(q), q]));
      const safe = run.changes.filter((c) => {
        const q = current.get(pair(c));
        return (
          q &&
          q.updatedAt.getTime() === c.version.getTime() &&
          [q.qtyOrdered, q.qtyReceived, q.qtySold, q.qtyStock].every((n, i) => n === c.after[i])
        );
      });
      const conflicts = run.changes.length - safe.length;
      if (actor) {
        await writeQuantities(
          tx,
          safe
            .filter((c) => c.before.length)
            .map(({ productId, storeId, before: [ordered, received, sold, stock] }) => ({
              productId,
              storeId,
              ordered,
              received,
              sold,
              stock,
            })),
        );
        const remove = safe.filter((c) => !c.before.length);
        if (remove.length)
          await tx.$executeRaw`DELETE FROM store_product_qty WHERE (product_id,store_id) IN (SELECT * FROM unnest(${remove.map((c) => c.productId)}::uuid[],${remove.map((c) => c.storeId)}::uuid[]))`;
        await tx.importRun.update({
          where: { runId },
          data: {
            status: "rolledBack",
            note:
              actor +
              " khôi phục " +
              safe.length +
              " cặp, " +
              conflicts +
              " xung đột · " +
              localTime().slice(0, 16) +
              (run.note ? "\n" + run.note : ""),
          },
        });
      }
      return { safe: safe.length, conflicts };
    },
    { timeout: 60000 },
  );
}
