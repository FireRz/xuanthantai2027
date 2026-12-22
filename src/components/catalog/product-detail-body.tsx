import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { storeColumns, storeRows, type StoreSort } from "@/lib/store-rows";
import { formatInt, formatPercent, formatVnd, orDash } from "@/lib/format";
import { sellThrough } from "@/lib/metrics";
import { stockStatus } from "@/lib/status";
import { regionLabel } from "@/lib/region";
import { cn } from "@/lib/utils";
import type { ViewerDetail } from "@/server/services/product-detail";
import type { ProductNeighbors } from "@/server/services/product-neighbors";
import { ProductGallery } from "./product-gallery";
import { NeighborPosition } from "./product-swipe";
import { StatusBadge } from "./status-badge";

/** Nội dung popup một SP (dựng được cả trên máy chủ lẫn trình duyệt khi chuyển SP). */
const pinned = "sticky left-0 z-10 border-line border-r shadow-[2px_0_3px_-2px_#0003]";
const toggle =
  "min-h-11 rounded-lg border border-line px-2.5 text-sm font-medium aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white";
const num = "text-right tabular-nums";
const totalCell = "border-ink border-t-2 bg-white px-3 py-2";

// Khung cuộn ngang giữ sticky bên trong bảng. Trên điện thoại, dịch chính hàng
// tiêu đề theo popup để vẫn bấm sắp xếp được, không tạo thêm vùng cuộn dọc.
function useStoreHeader(photo: boolean) {
  const tableRef = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const table = tableRef.current;
    const head = table?.tHead;
    const card = table?.closest<HTMLElement>("[data-testid=product-dialog-card]");
    const title = card?.querySelector("#product-dialog-title")?.parentElement;
    if (!table || !head || !card || !title) return;
    const update = () => {
      const offset = title.getBoundingClientRect().bottom - table.getBoundingClientRect().top;
      head.style.setProperty("--header-offset", `${Math.max(0, offset)}px`);
    };
    const resize = new ResizeObserver(update);
    resize.observe(title);
    resize.observe(table);
    card.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      card.removeEventListener("scroll", update);
    };
  }, [photo]);
  return tableRef;
}

/** Tồn = 0 trong khi hàng đã về: cần chú ý (hết hàng). */
const soldOut = (stock: number, received: number) => stock === 0 && received > 0;

export function DetailBody({
  detail: d,
  filterStore,
  photo,
  outgoingNeighbors,
}: {
  detail: ViewerDetail;
  filterStore: string | null;
  photo: boolean;
  /** Giữ số thứ tự của lớp cũ trong lúc mờ dần. */
  outgoingNeighbors?: ProductNeighbors | null;
}) {
  const showSales = d.totalSold !== undefined;
  const tableRef = useStoreHeader(photo);
  const [sort, setSort] = useState<StoreSort | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(false);
  const [inStock, setInStock] = useState(false);
  const filteredRows = photo ? [] : storeRows(d.stores, sort, query, active, inStock);
  const t = d.total;
  const classification = [d.brandName, d.lineName, d.collectionName ?? "Không thuộc BST"].join(
    " · ",
  );
  const filtered = filterStore?.toUpperCase() ?? null;
  // Tóm tắt: số của cửa hàng đang lọc, không lọc thì của tất cả cửa hàng.
  const sum = d.scope
    ? { m: d.scope.metrics, sold: d.scope.sold, stock: d.scope.stock }
    : { m: t, sold: d.totalSold, stock: d.totalStock };
  const allLabel = d.region ? `${regionLabel(d.region)} · tất cả cửa hàng` : "Tất cả cửa hàng";
  const scopeLabel = d.scope ? `Cửa hàng ${d.scope.code} · ${d.scope.name}` : allLabel;
  return (
    // Máy tính: tiêu đề cột ghim trong bảng, TỔNG cuộn cùng các cửa hàng.
    // Điện thoại: cả popup cuộn một lần, bảng chỉ cuộn ngang — không còn hai thanh cuộn lồng nhau.
    <div
      data-testid={outgoingNeighbors === undefined ? "product-detail" : undefined}
      data-sku={d.sku}
      data-photo={photo ? "" : undefined}
      className="md:flex md:min-h-0 md:flex-1 md:flex-col md:overflow-y-auto"
    >
      {/* Vùng vuốt sang SP trước/sau: ảnh + khối thông tin (không gồm bảng cửa hàng — bảng đó cuộn ngang). */}
      <div
        data-swipe-area
        className="grid shrink-0 touch-pan-y touch-pinch-zoom gap-4 p-4 md:grid-cols-[300px_1fr] md:gap-6 md:px-6 md:py-5"
      >
        <ProductGallery key={d.sku} images={d.gallery} alt={d.name ?? d.sku} photo={photo} />
        <div className="min-w-0">
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-ink-muted font-medium tracking-wide uppercase">{d.sku}</span>
            <NeighborPosition outgoingNeighbors={outgoingNeighbors} />
          </p>
          <p className="my-1.5">{classification}</p>
          <p>Tuổi vàng: {orDash(d.materialName)}</p>
          <p>Chủng loại: {orDash(d.productTypeName)}</p>
          <div className="my-2">
            <p className="text-xl font-bold tabular-nums">{formatVnd(d.priceVnd)}</p>
            {d.priceVnd !== null && (
              <p className="text-sm text-gray-600 italic">
                (Giá thay đổi tùy theo trọng lượng vàng)
              </p>
            )}
          </div>
          {!photo && (
            <div
              data-testid="detail-summary"
              className="bg-gold-soft flex flex-col gap-2 rounded-xl px-3.5 py-3 font-medium tabular-nums"
            >
              <p data-testid="detail-scope" className="text-brand text-sm font-semibold">
                {scopeLabel}
              </p>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span>
                  BPH <b>{formatInt(sum.m.ordered)}</b>
                </span>
                <span>
                  Về <b>{formatInt(sum.m.received)}</b>
                </span>
                <span>
                  Thiếu <b>{formatInt(sum.m.shortage)}</b>
                </span>
                <b>{formatPercent(sum.m.rate)}</b>
                <StatusBadge status={stockStatus(sum.m)} />
              </p>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {showSales && (
                  <span>
                    Bán <b>{formatInt(sum.sold)}</b>
                  </span>
                )}
                <span>
                  Tồn{" "}
                  <b className={cn(soldOut(sum.stock, sum.m.received) && "text-status-short-fg")}>
                    {formatInt(sum.stock)}
                  </b>
                </span>
                {showSales && (
                  <span>
                    % Bán <b>{formatPercent(sellThrough(sum.sold ?? 0, sum.stock))}</b>
                  </span>
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      {!photo && (
        <>
          <div className="mx-4 mb-2 shrink-0 space-y-2 md:mx-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
              <h3 className="font-semibold">
                {d.region ? `Cửa hàng ${regionLabel(d.region)}` : "Tất cả cửa hàng"}
              </h3>
              <span aria-live="polite" className="text-ink-muted text-xs">
                Hiển thị {filteredRows.length}/{d.stores.length} cửa hàng
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Tìm mã hoặc tên cửa hàng"
                placeholder="Tìm mã hoặc tên cửa hàng"
                className="border-line focus:border-brand min-h-11 min-w-0 flex-[1_1_13rem] rounded-lg border px-3 text-base md:text-sm"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    setQuery("");
                  }
                }}
              />
              <button
                type="button"
                className={toggle}
                aria-pressed={active}
                onClick={() => setActive(!active)}
              >
                {showSales ? "Chỉ cửa hàng đã nhận/bán" : "Chỉ cửa hàng đã nhận"}
              </button>
              <button
                type="button"
                className={toggle}
                aria-pressed={inStock}
                onClick={() => setInStock(!inStock)}
              >
                Chỉ còn tồn
              </button>
              {(active || inStock || query) && (
                <button
                  type="button"
                  className="text-brand min-h-11 px-1 text-sm font-semibold underline"
                  onClick={() => {
                    setQuery("");
                    setActive(false);
                    setInStock(false);
                  }}
                >
                  Xóa lọc
                </button>
              )}
            </div>
          </div>
          <div className="border-line isolate mx-4 mb-4 scroll-pt-12 scroll-pl-28 overflow-x-auto rounded-xl border md:mx-6 md:mb-6 md:min-h-44 md:flex-1 md:scroll-pl-44 md:overflow-y-auto">
            <table
              ref={tableRef}
              data-testid="store-qty-table"
              className="metric-grid store-metrics w-full border-separate border-spacing-0 text-[13px] md:text-[15px]"
            >
              <caption className="sr-only">Số lượng theo từng cửa hàng</caption>
              <thead className="max-md:relative max-md:z-20 max-md:translate-y-[var(--header-offset,0px)]">
                <tr>
                  {(Object.keys(storeColumns) as StoreSort["key"][])
                    .filter((key) => showSales || (key !== "sold" && key !== "sellThrough"))
                    .map((key) => {
                      const selected = sort?.key === key;
                      const descending = selected && sort?.descending;
                      const Icon = selected ? (descending ? ArrowDown : ArrowUp) : ArrowUpDown;
                      return (
                        <th
                          key={key}
                          scope="col"
                          aria-sort={selected ? (descending ? "descending" : "ascending") : "none"}
                          className={cn(
                            "bg-gold-soft text-ink-muted sticky top-0 z-20 p-0 text-xs font-semibold",
                            key === "code" && [pinned, "z-30"],
                            selected && "text-brand",
                          )}
                        >
                          <button
                            type="button"
                            className={cn(
                              "flex min-h-11 w-full min-w-11 items-center justify-end gap-1 px-2 whitespace-nowrap focus-visible:outline-offset-[-3px]",
                              (key === "code" || key === "status") && "justify-start",
                            )}
                            onClick={() => setSort({ key, descending: selected && !descending })}
                          >
                            {storeColumns[key]}
                            <Icon
                              className={cn("size-3.5", !selected && "opacity-50")}
                              aria-hidden
                            />
                          </button>
                        </th>
                      );
                    })}
                </tr>
              </thead>
              <tbody>
                {!filteredRows.length && (
                  <tr>
                    <td colSpan={showSales ? 9 : 7} className="px-3 py-6">
                      <p className="text-ink-muted sticky left-3 w-60 text-sm">
                        Không có cửa hàng phù hợp.
                      </p>
                    </td>
                  </tr>
                )}
                {filteredRows.map((s) => {
                  const hl = filtered !== null && s.code.toUpperCase() === filtered;
                  return (
                    <tr
                      key={s.code}
                      data-testid="store-qty-row"
                      data-store={s.code}
                      data-highlight={hl ? "true" : undefined}
                      aria-current={hl ? "true" : undefined}
                      className={cn(
                        "[&>td]:border-line [&>td]:border-t",
                        hl && "bg-gold-soft font-semibold",
                      )}
                    >
                      <td className={cn(pinned, "px-2 py-2", hl ? "bg-gold-soft" : "bg-white")}>
                        <div className="w-24 text-left wrap-anywhere md:w-40">
                          <span className="font-semibold">{s.code}</span>
                          <span className="text-ink-muted block text-xs">{s.name}</span>
                        </div>
                      </td>
                      <td className={`px-3 py-2 ${num}`}>{formatInt(s.metrics.ordered)}</td>
                      <td className={`px-3 py-2 ${num}`}>{formatInt(s.metrics.received)}</td>
                      <td className={`px-3 py-2 ${num}`}>{formatInt(s.metrics.shortage)}</td>
                      <td className={`px-3 py-2 ${num}`}>{formatPercent(s.metrics.rate)}</td>
                      {showSales && <td className={`px-3 py-2 ${num}`}>{formatInt(s.sold)}</td>}
                      <td
                        className={cn(
                          `px-3 py-2 ${num}`,
                          soldOut(s.stock, s.metrics.received) && "text-status-short-fg font-bold",
                        )}
                      >
                        {formatInt(s.stock)}
                      </td>
                      {showSales && (
                        <td className={`px-3 py-2 ${num}`}>
                          {formatPercent(sellThrough(s.sold ?? 0, s.stock))}
                        </td>
                      )}
                      <td className="px-3 py-2">
                        <StatusBadge status={stockStatus(s.metrics)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr data-testid="store-qty-total" className="font-bold">
                  <th scope="row" className={cn(totalCell, pinned, "px-2 text-left")}>
                    TỔNG <span className="block text-xs font-normal">Toàn phạm vi</span>
                  </th>
                  <td className={`${totalCell} ${num}`}>{formatInt(t.ordered)}</td>
                  <td className={`${totalCell} ${num}`}>{formatInt(t.received)}</td>
                  <td className={`${totalCell} ${num}`}>{formatInt(t.shortage)}</td>
                  <td className={`${totalCell} ${num}`}>{formatPercent(t.rate)}</td>
                  {showSales && <td className={`${totalCell} ${num}`}>{formatInt(d.totalSold)}</td>}
                  <td className={`${totalCell} ${num}`}>{formatInt(d.totalStock)}</td>
                  {showSales && (
                    <td className={`${totalCell} ${num}`}>
                      {formatPercent(sellThrough(d.totalSold ?? 0, d.totalStock))}
                    </td>
                  )}
                  <td className={totalCell}>
                    <StatusBadge status={stockStatus(t)} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
