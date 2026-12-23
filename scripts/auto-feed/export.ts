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
import { Feed, sources, quantities, pairKey, type Config } from "./aggregate";
import { readCatalog } from "./catalog";
import { dataDay, discover, localDay, snapshot, type Input } from "./sources";

async function workbook(
  path: string,
  feed: Feed,
  catalog: Awaited<ReturnType<typeof readCatalog>>,
) {
  const book = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: path });
  const sheet = book.addWorksheet(SHEET_QUANTITIES);
  sheet.columns = QUANTITY_COLUMNS.map(({ key, header, width }) => ({
    key,
    header,
    width: width + 3,
  }));
  const { skus: products, stores } = catalog;
  for (const pair of feed.pairs.values()) {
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
  const result = analyzeImport(data, ref, false);
  // With an empty reference, explicit zero rows count as unchanged.
  if (result.summary.errors || data.quantities?.rows.length !== feed.pairs.size)
    throw Error("Không qua kiểm tra nhập web");
  let i = 0;
  for (const pair of feed.pairs.values()) {
    const row = data.quantities.rows[i++].cells;
    if (
      row.sku !== pair.sku ||
      row.store !== pair.store ||
      sources.some((k) => String(pair[k]) !== row[k])
    )
      throw Error("Sai số khi đọc lại");
  }
}

function csv(text: string) {
  const safe = /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
const instruction =
  "Không bật Thay toàn bộ theo cửa hàng. File đã ghi 0 cho từng cặp cũ còn trong phạm vi. SKU và cửa hàng mới thêm trên web chỉ được cập nhật sau khi xuất lại danh mục.";

// latest.xlsx is the atomic checkpoint itself, so a dry run or failed publish
// cannot advance the set of pairs independently of the actual output.
async function previousPairs(out: string) {
  let bytes: Buffer;
  try {
    bytes = await readFile(join(out, "latest.xlsx"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const { quantities: q } = await readWorkbook(bytes);
  if (!q?.rows.length || q.missingColumns.length) throw Error("Sai cấu trúc latest.xlsx");
  return q.rows.map(({ cells: { sku, store } }) => {
    if (!sku || !store) throw Error("Thiếu khóa trong latest.xlsx");
    return { sku, store };
  });
}
const md = (s: string) => s.replace(/[|\r\n<>]/g, " ");
export async function run(
  config: Config,
  dryRun: boolean,
  now = Date.now(),
  wait?: Parameters<typeof snapshot>[4],
  scheduled = false,
  runId = randomUUID(),
) {
  const day = localDay(now),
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
    totals,
    beforeFilter,
    catalogSummary;
  await log("start");
  try {
    const copies = await mkdtemp(join(stage, "copies-"));
    try {
      const catalog = await readCatalog(config.webExportPath);
      for (const plant of feed.ignored.keys()) catalog.stores.delete(plant);
      feed.skuByPrefix = catalog.skuByPrefix;
      feed.stores = catalog.stores;
      const mtime = (await stat(config.webExportPath)).mtime;
      if (now - mtime.getTime() > config.webExportMaxDays * 86400000)
        feed.warnings.push(
          "Bản xuất web cũ hơn " +
            config.webExportMaxDays +
            " ngày. Hãy tải lại để cập nhật SKU và cửa hàng mới.",
        );
      const previous = await previousPairs(config.out);
      await discover(config, day, files, feed.warnings);
      await snapshot(feed, files, copies, now, wait);
      for (const f of files)
        if (f.copy) {
          f.stats = await feed.add(f.source, f.copy);
          await rm(f.copy);
        }
      beforeFilter = feed.finish();
      totals = quantities();
      const absent = new Set(catalog.stores);
      const unmatched = ["SKU,Cửa hàng,Đặt,Về,Bán,Tồn,Thiếu SKU,Thiếu cửa hàng,Số dòng,Tổng lượng"];
      const unknownSkus = [unmatched[0]];
      for (const [key, p] of feed.pairs) {
        const noSku = !catalog.skus.has(p.sku),
          noStore = !catalog.stores.has(p.store);
        if (!noStore && !sources.some((k) => p[k] !== 0)) {
          feed.pairs.delete(key);
          continue;
        }
        if (noSku || noStore) {
          (noStore ? unmatched : unknownSkus).push(
            [
              csv(p.sku),
              csv(p.store),
              ...sources.map((k) => p[k]),
              Number(noSku),
              Number(noStore),
              p.rows,
              sources.reduce((sum, k) => sum + p[k], 0),
            ].join(","),
          );
          feed.pairs.delete(key);
        } else {
          absent.delete(p.store);
          for (const k of sources) totals[k] += p[k];
        }
      }
      let zeroPairs = 0;
      for (const { sku, store } of [...catalog.pairs, ...previous]) {
        if (!catalog.skus.has(sku) || !catalog.stores.has(store)) continue;
        const key = pairKey(sku, store);
        if (feed.pairs.has(key)) continue;
        feed.pairs.set(key, { sku, store, rows: 0, ...quantities() });
        zeroPairs++;
      }
      catalogSummary = {
        mtime,
        zeroPairs,
        previousPairs: previous.length,
        webPairs: catalog.pairs.length,
        path: config.webExportPath,
        hash: catalog.hash,
        skus: catalog.skus.size,
        stores: catalog.stores.size,
        absent: [...absent],
        unmatched: unmatched.length - 1,
        unknownSkus: unknownSkus.length - 1,
      };
      if (unmatched.length > 1) {
        await writeFile(join(stage, "unmatched.csv"), "\uFEFF" + unmatched.join("\r\n"));
        feed.warnings.push(catalogSummary.unmatched + " cặp có plant lạ, xem unmatched.csv");
      }
      if (unknownSkus.length > 1) {
        await writeFile(join(stage, "unknown-skus.csv"), "\uFEFF" + unknownSkus.join("\r\n"));
        feed.warnings.push(
          catalogSummary.unknownSkus + " cặp có SKU ngoài danh mục, xem unknown-skus.csv",
        );
      }
      if (absent.size)
        feed.warnings.push(
          "Cửa hàng không có lượng khác 0, chỉ ghi 0 cho cặp cũ: " + [...absent].join(", "),
        );
      if (!feed.pairs.size) throw Error("Không có cặp khớp danh mục");
      await workbook(join(stage, "import.xlsx"), feed, catalog);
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
      ignoredPlants: {
        label: "Bỏ qua có chủ đích",
        reasons: config.ignoredPlantReasons,
        plants: Object.fromEntries(feed.ignored),
      },
      catalogSummary,
      exportedPairs: error ? [] : [...feed.pairs.values()].map(({ sku, store }) => [sku, store]),
      beforeFilter,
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
      catalogSummary ? "Số cặp ghi cả bốn lượng bằng 0: " + catalogSummary.zeroPairs : "",
      "",
      "Bán năm " +
        dataDay(day).slice(0, 4) +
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
      "## Bỏ qua có chủ đích",
      "",
      "| Plant | Lý do | Số dòng | Đặt | Về | Bán | Tồn |",
      "|---|---|---:|---:|---:|---:|---:|",
      ...[...feed.ignored].map(([plant, q]) =>
        [
          "",
          md(plant),
          md(config.ignoredPlantReasons[plant] ?? ""),
          q.rows,
          q.ordered,
          q.received,
          q.sold,
          q.stock,
          "",
        ].join("|"),
      ),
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
