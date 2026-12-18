import ExcelJS from "exceljs";
import {
  appendFile,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { QUANTITY_COLUMNS, SHEET_QUANTITIES } from "@/lib/excel-template";
import { readWorkbook } from "@/server/import/read-workbook";
import { analyzeImport, type ReferenceData } from "@/server/import/analyze";
import { Feed, sources, type Config } from "./aggregate";
import { discover, localDay, snapshot, type Input } from "./sources";

async function workbook(path: string, feed: Feed) {
  const book = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: path });
  const sheet = book.addWorksheet(SHEET_QUANTITIES);
  sheet.columns = QUANTITY_COLUMNS.map(({ key, header, width }) => ({
    key,
    header,
    width: width + 3,
  }));
  const products = new Set<string>(),
    stores = new Set<string>();
  for (const pair of feed.pairs.values()) {
    products.add(pair.sku);
    stores.add(pair.store);
    sheet.addRow(pair).commit();
  }
  await book.commit();
  if ((await stat(path)).size > 25 * 1024 ** 2) throw Error("Vượt giới hạn 25 MiB");
  const data = await readWorkbook(await readFile(path));
  const ref: ReferenceData = {
    brands: [],
    lines: [],
    collections: [],
    materials: [],
    productTypes: [],
    priceRanges: [],
    quantities: [],
    stores: [...stores].map((code) => ({ code, id: code })),
    products: [...products].map((sku) => ({
      sku,
      id: sku,
      occasion: "THAN_TAI",
      name: null,
      brandId: "",
      productLineId: "",
      collectionId: null,
      materialId: null,
      productTypeId: null,
      priceRangeId: null,
      priceVnd: null,
    })),
  };
  const result = analyzeImport(data, ref, true);
  if (result.summary.errors || result.plan.quantityWrites.length !== feed.pairs.size)
    throw Error("Không qua kiểm tra nhập web");
  let i = 0;
  for (const pair of feed.pairs.values()) {
    const row = result.plan.quantityWrites[i++];
    if (
      row.productId !== pair.sku ||
      row.storeId !== pair.store ||
      sources.some((k) => pair[k] !== row[k])
    )
      throw Error("Sai số khi đọc lại");
  }
}

function csv(text: string) {
  const safe = /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
const instruction =
  "Chỉ xuất cặp khác 0. Bật Thay toàn bộ theo cửa hàng sau khi kiểm tra phạm vi và các dòng sẽ về 0 (kể cả SP ẩn). Cửa hàng vắng hoàn toàn không được đặt về 0. Chưa đối chiếu danh mục thật.";
const md = (s: string) => s.replace(/[|\r\n<>]/g, " ");
export async function run(
  config: Config,
  dryRun: boolean,
  now = Date.now(),
  wait?: Parameters<typeof snapshot>[4],
  scheduled = false,
) {
  const day = localDay(now),
    runId = randomUUID(),
    base = join(config.out, day),
    dir = join(base, runId);
  await mkdir(base, { recursive: true });
  const stage = await mkdtemp(join(base, ".tmp-"));
  const feed = new Feed(config, day),
    files: Input[] = [];
  const log = (event: string) =>
    appendFile(
      join(config.out, day + ".jsonl"),
      JSON.stringify({
        runId,
        event,
        scheduled,
        at: new Date(),
        dryRun,
        error,
        pairs: feed.pairs.size,
        warnings: feed.warnings,
      }) + "\n",
    );
  let error = "",
    totals;
  await log("start");
  try {
    const copies = await mkdtemp(join(stage, "copies-"));
    try {
      await discover(config, day, files);
      await snapshot(feed, files, copies, now, wait);
      for (const f of files)
        if (f.copy) {
          f.stats = await feed.add(f.source, f.copy);
          await rm(f.copy);
        }
      totals = feed.finish();
      await workbook(join(stage, "import.xlsx"), feed);
    } catch (e) {
      error = String(e);
      await rm(join(stage, "import.xlsx"), { force: true });
    } finally {
      await rm(copies, { recursive: true, force: true });
      for (const f of files) delete f.copy;
    }
    const locations = [...feed.locations.values()].sort((a, b) => a.code.localeCompare(b.code));
    const manifest = {
      day,
      runId,
      dryRun,
      error,
      instruction,
      files,
      totals,
      pairs: feed.pairs.size,
      anomalies: feed.anomalies,
      warnings: feed.warnings,
      locations,
      review: feed.review.size,
    };
    await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2));
    const review = [
      "Nguồn,Material,Số dòng,Tổng lượng",
      ...[...feed.review.values()].map((r) =>
        [r.source, csv(r.material), r.rows, r.total].join(","),
      ),
    ];
    await writeFile(join(stage, "can-duyet.csv"), "\uFEFF" + review.join("\r\n"));
    const report = [
      "# Số lượng " + day + " · " + runId,
      "",
      error ? "**DỪNG** " + md(error) : dryRun ? "Chạy thử, giữ latest" : "Đã kiểm tra file",
      instruction,
      "",
      "Bán năm " +
        day.slice(0, 4) +
        " · Về từ 01/2026 · " +
        feed.pairs.size +
        " cặp · " +
        feed.review.size +
        " mã/nguồn cần duyệt",
      totals
        ? "Đặt " +
          totals.ordered +
          " · Về " +
          totals.received +
          " · Bán " +
          totals.sold +
          " · Tồn " +
          totals.stock
        : "",
      "",
      ...feed.warnings.map((w) => "- " + md(w)),
      "",
      "| File | Dòng | Hợp lệ | Loại | Tổng hợp lệ |",
      "|---|---:|---:|---:|---:|",
      ...files.flatMap((f) =>
        f.stats
          ? [
              [
                "",
                md(basename(f.path)),
                f.stats.rows,
                f.stats.valid,
                f.stats.excluded,
                f.stats.accepted,
                "",
              ].join("|"),
            ]
          : [],
      ),
      "",
      "| Kho | Mô tả | Tính tồn |",
      "|---|---|---|",
      ...locations.map((l) =>
        ["", md(l.code) || "(trống)", md(l.description), l.excluded ? "Loại" : "Có", ""].join("|"),
      ),
    ];
    await writeFile(join(stage, "report.md"), report.join("\n"));
    await rename(stage, dir);
    if (!error && !dryRun) {
      const x = join(config.out, "." + runId + ".xlsx"),
        r = x + ".md",
        previous = r + ".previous",
        reportPath = join(config.out, "latest-report.md");
      try {
        await copyFile(join(dir, "import.xlsx"), x);
        await copyFile(join(dir, "report.md"), r);
        let hadReport = true;
        try {
          await copyFile(reportPath, previous);
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
          hadReport = false;
        }
        await rename(r, reportPath);
        try {
          await rename(x, join(config.out, "latest.xlsx"));
        } catch (e) {
          if (hadReport) await rename(previous, reportPath);
          else await rm(reportPath);
          throw e;
        }
      } finally {
        await rm(previous, { force: true });
        await rm(x, { force: true });
        await rm(r, { force: true });
      }
    }
    await log(error ? "blocked" : dryRun ? "verified" : "published");
    return { dir, ...manifest };
  } catch (e) {
    error = String(e);
    await log("failed");
    throw e;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
