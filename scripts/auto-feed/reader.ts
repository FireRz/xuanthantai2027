import JSZip from "jszip";
import { readFile } from "node:fs/promises";

type Row = Record<string, string>;
const entities: Row = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(value: string) {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (_, k: string) => entities[k] ?? String.fromCodePoint(Number(k.slice(1).replace(/^x/, "0x"))),
  );
}

// Tokenize the known OOXML subset as bytes. Never decode skipped cell bodies or
// unreferenced shared strings, even for inline text in the sales workbook.
async function scan(
  entry: JSZip.JSZipObject,
  tag: (name: string) => void,
  wanted: () => boolean,
  body: (s: string) => void,
) {
  await new Promise<void>((resolve, reject) => {
    let inside = false,
      pending: Buffer[] = [];
    const input = entry.nodeStream();
    input
      .on("error", reject)
      .on("end", () => (inside ? reject(Error("XML chưa đóng")) : resolve()));
    input.on("data", (chunk: Buffer) => {
      try {
        let pos = 0;
        while (pos < chunk.length) {
          const end = chunk.indexOf(inside ? 62 : 60, pos);
          if (inside || wanted()) {
            const bytes = chunk.subarray(pos, end < 0 ? chunk.length : end);
            if (end < 0) pending.push(bytes);
            else {
              const token = (pending.length ? Buffer.concat([...pending, bytes]) : bytes).toString(
                "utf8",
              );
              pending = [];
              if (inside) tag(token);
              else body(token);
            }
          }
          if (end < 0) break;
          inside = !inside;
          pos = end + 1;
        }
      } catch (error) {
        input.pause();
        reject(error);
      }
    });
  });
}

export async function readRows(
  path: string,
  columns: string[],
  visit: (index: number, row: Row) => void,
) {
  const zip = await JSZip.loadAsync(await readFile(path));
  const sheets = zip.file(/^xl\/worksheets\/sheet\d+\.xml$/);
  if (sheets.length !== 1) throw Error("Cần đúng một sheet dữ liệu");
  const strings = new Map<number, string>();
  const shared = zip.file("xl/sharedStrings.xml");
  async function pass(collect: boolean) {
    let row: Row = {},
      index = 0,
      col = "",
      type = "",
      value = "",
      reading = false,
      closed = false;
    await scan(
      sheets[0],
      (tag) => {
        if (tag.startsWith("row ")) {
          index = Number(/\br="(\d+)"/.exec(tag)?.[1]);
          if (!index) throw Error("Thiếu số dòng");
          row = {};
        } else if (tag.startsWith("c ")) {
          const key = /\br="([A-Z]+)\d+"/.exec(tag)?.[1] ?? "";
          col = columns.includes(key) && !tag.endsWith("/") ? key : "";
          if (col) {
            type = /\bt="(\w+)"/.exec(tag)?.[1] ?? "n";
            value = "";
          }
        } else if (tag === "/c" && col) {
          if (type === "s" && value !== "") {
            const id = Number(value);
            if (collect) strings.set(id, "");
            else {
              const s = strings.get(id);
              if (s === undefined) throw Error("Sai chỉ mục chuỗi");
              row[col] = s;
            }
          } else if (!collect) row[col] = decode(value).trim();
          col = "";
        } else if (tag === "/row" && !collect) visit(index, row);
        else if (tag === "/sheetData") closed = true;
        else if (col) {
          if (/^f(?: |$|\/)/.test(tag)) throw Error("Có công thức tại " + col + index);
          reading = tag === "v" || tag === "t" || tag.startsWith("t ");
        }
      },
      () => !!col && reading,
      (s) => {
        value += s;
      },
    );
    if (!closed) throw Error("Thiếu sheetData");
  }
  if (shared) {
    await pass(true);
    let id = -1,
      reading = false,
      value = "";
    await scan(
      shared,
      (tag) => {
        if (tag === "si" || tag.startsWith("si ")) {
          id++;
          value = "";
        }
        if (tag === "/si" && strings.has(id)) strings.set(id, decode(value).trim());
        reading = strings.has(id) && (tag === "t" || tag.startsWith("t "));
      },
      () => reading,
      (s) => {
        value += s;
      },
    );
    for (const key of strings.keys()) if (key > id) throw Error("Thiếu chuỗi dùng chung");
  }
  await pass(false);
}
