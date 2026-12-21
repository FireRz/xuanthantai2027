import { afterEach, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanOutputs } from "../../scripts/auto-feed/retention";

let base: string, out: string, test: string;
const now = Date.parse("2026-12-20T17:01:00Z");
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "feed-retention-")));
  out = join(base, "out");
  test = join(base, "out-test");
  await mkdir(out);
  await mkdir(test);
});
afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});
async function run(root: string, date: string, id: string = randomUUID()) {
  const dir = join(root, date, id);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "report.md"), "ok");
  return dir;
}
const clean = (days = 30) => cleanOutputs(out, days, now, base);
it("uses VN calendar dates, preserves the boundary, checkpoints and unrelated files", async () => {
  const expired = await run(out, "2026-11-20");
  const expiredTest = await run(test, "2026-12-13");
  const keep = [
    await run(out, "2026-11-21"),
    await run(out, "2026-12-21"),
    await run(test, "2026-12-14"),
    await run(out, "2026-02-30"),
    await run(out, "2025-01-01", "unrelated"),
  ];
  for (const name of [
    "latest.xlsx",
    "last-upload.xlsx",
    "latest-report.md",
    "upload.json",
    "token-sha256.txt",
    "web-report-old.xlsx",
    "2026-09-22.jsonl",
  ]) {
    keep.push(join(out, name));
    await writeFile(join(out, name), "");
  }
  const oldLog = join(out, "2026-09-21.jsonl");
  await writeFile(oldLog, "");
  await clean(0);
  expect([expired, expiredTest, oldLog].every((p) => existsSync(p))).toBe(true);
  await clean();
  expect([expired, expiredTest, oldLog].some((p) => existsSync(p))).toBe(false);
  expect(keep.every((p) => existsSync(p))).toBe(true);
  expect(await readFile(join(out, "2026-12-21.jsonl"), "utf8")).toContain("retention-deleted");
});
it("remembers successful uploads and exports even after expiring their logs", async () => {
  const a = randomUUID(),
    b = randomUUID(),
    c = randomUUID();
  const dirs = await Promise.all([a, b, c].map((id) => run(out, "2026-01-01", id)));
  await writeFile(
    join(out, "2026-01-01.jsonl"),
    [
      ["uploaded", a],
      ["published", b],
      ["failed", c],
    ]
      .map(([event, runId]) => JSON.stringify({ event, runId }))
      .join("\n"),
  );
  await clean();
  await clean();
  expect(dirs.map((p) => existsSync(p))).toEqual([true, true, false]);
});
it("rejects foreign roots and junctions without following the target", async () => {
  const other = join(base, "other");
  const dir = await run(other, "2026-01-01");
  await expect(cleanOutputs(other, 30, now, base)).rejects.toThrow();
  await symlink(join(other, "2026-01-01"), join(out, "2026-01-01"), "junction");
  await expect(clean()).rejects.toThrow();
  expect(existsSync(dir)).toBe(true);
});
it("protects nested junctions, unexpected files and manual uploads", async () => {
  const old = await run(out, "2025-02-01");
  const manual = await run(out, "2025-02-02");
  await writeFile(join(old, "web-report.xlsx"), "");
  await writeFile(join(manual, "upload-result.json"), JSON.stringify({ status: "applied" }));
  await clean(1);
  expect(existsSync(old) && existsSync(manual)).toBe(true);
  await symlink(test, join(manual, "import.xlsx"), "junction");
  await expect(clean()).rejects.toThrow();
  expect(existsSync(test)).toBe(true);
});
