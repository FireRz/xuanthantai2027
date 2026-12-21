import { appendFile, lstat, readFile, readdir, realpath, rmdir, unlink } from "node:fs/promises";
import { join, parse, relative, resolve, sep } from "node:path";
import { localDay } from "./sources";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const artifacts = new Set([
  "import.xlsx",
  "manifest.json",
  "report.md",
  "can-duyet.csv",
  "unknown-skus.csv",
  "unmatched.csv",
  "upload-result.json",
]);
function dayNumber(name: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(name)) return NaN;
  const ms = Date.parse(name);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === name
    ? ms / 86400000
    : NaN;
}

// Check every ancestor, including the configured root. Never recurse into a run.
async function check(path: string, directory: boolean) {
  const info = await lstat(path);
  if (
    info.isSymbolicLink() ||
    !(directory ? info.isDirectory() : info.isFile() && info.nlink === 1) ||
    relative(path, await realpath(path)) !== ""
  )
    throw Error("Đường dẫn không an toàn: " + path);
}

async function prune(root: string, days: number, today: string) {
  let parent = parse(root).root;
  for (const part of relative(parent, root).split(sep)) {
    parent = join(parent, part);
    try {
      await check(parent, true);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
  }
  const names = (await readdir(root)).sort();
  const logs = names.filter(
    (n) => n.endsWith(".jsonl") && Number.isFinite(dayNumber(n.slice(0, -6))),
  );
  const journal = join(root, today + ".jsonl");
  const audit = async (event: string, details: object) => {
    await check(root, true);
    if (!(await readdir(root)).includes(today + ".jsonl"))
      await appendFile(journal, "", { flag: "ax" });
    await check(journal, false);
    await appendFile(journal, JSON.stringify({ event, at: new Date(), ...details }) + "\n");
  };
  // Carry the last successful IDs forward before their source journals expire.
  const last = new Map<string, string>();
  for (const name of logs) {
    const file = join(root, name);
    await check(file, false);
    for (const line of (await readFile(file, "utf8")).split(/\r?\n/)) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line);
      for (const event of ["published", "uploaded", "verified"]) {
        const id =
          entry.event === event
            ? entry.runId
            : entry.event === "retention-kept"
              ? entry.last?.[event]
              : undefined;
        if (id && uuid.test(id)) last.set(event, id);
      }
    }
  }
  const expired = logs.filter((n) => dayNumber(today) - dayNumber(n.slice(0, -6)) > 90);
  if (expired.length) await audit("retention-kept", { last: Object.fromEntries(last) });
  const keep = new Set(last.values());
  const candidates: { path: string; files: string[] }[] = [];
  // If manual receipts have no recorded time, keep all ties on the newest day.
  const receipts = new Set<string>();
  let latestReceiptDay = "";
  for (const day of names) {
    if (!Number.isFinite(dayNumber(day))) continue;
    const folder = join(root, day);
    await check(folder, true);
    for (const id of await readdir(folder)) {
      if (!uuid.test(id)) continue;
      const path = join(folder, id);
      await check(path, true);
      const files = await readdir(path);
      // Manual uploads also produce a receipt but may have no scheduled log event.
      if (files.includes("upload-result.json")) {
        const file = join(path, "upload-result.json");
        await check(file, false);
        const result = JSON.parse(await readFile(file, "utf8"));
        if (result.status === "applied") {
          if (day !== latestReceiptDay) receipts.clear();
          latestReceiptDay = day;
          receipts.add(path);
        }
      }
      if (
        dayNumber(today) - dayNumber(day) > days &&
        !keep.has(id) &&
        files.every((f) => artifacts.has(f))
      ) {
        for (const file of files) await check(join(path, file), false);
        candidates.push({ path, files });
      }
    }
  }
  for (const { path, files } of candidates) {
    if (receipts.has(path)) continue;
    await audit("retention-start", { path: relative(root, path) });
    await check(path, true);
    for (const file of files) {
      const target = join(path, file);
      await check(target, false);
      await unlink(target);
    }
    await rmdir(path);
    await audit("retention-deleted", { path: relative(root, path) });
  }
  for (const name of names) {
    if (!(dayNumber(today) - dayNumber(name) > days)) continue;
    const path = join(root, name);
    await check(path, true);
    if (!(await readdir(path)).length) {
      await audit("retention-start", { path: name });
      await rmdir(path);
      await audit("retention-deleted", { path: name });
    }
  }
  for (const name of expired) {
    const file = join(root, name);
    await check(file, false);
    await unlink(file);
    await audit("retention-deleted", { path: name });
  }
}

export async function cleanOutputs(out: string, days: number, now: number, base = "D:/AutoFeed") {
  if (!Number.isSafeInteger(days) || days <= 0) return;
  const allowed = [resolve(base, "out"), resolve(base, "out-test")];
  if (!allowed.includes(resolve(out)) || out.split(/[\\/]/).includes(".."))
    throw Error("Ngoài phạm vi dọn dẹp");
  for (const root of allowed) await prune(root, root === allowed[0] ? days : 7, localDay(now));
}
