"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useOptimistic, useState, useTransition } from "react";
import {
  buildCatalogQuery,
  PHOTO_HIDDEN_SORTS,
  scopedAll,
  PAGE_SIZE,
  pruneInvalidSelections,
  type CatalogParams,
  type OwnedOption,
} from "@/lib/catalog-params";
import type { Occasion } from "@/lib/occasion";

/** Chuyển đổi một lựa chọn (thêm/bỏ) trong danh sách. */
export function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export interface GoOptions {
  /** `replace` (mặc định): không thêm mục vào lịch sử; `push`: thêm mục. */
  mode?: "replace" | "push";
  /** Neo cuộn sau khi điều hướng, ví dụ `#san-pham`. */
  hash?: string;
  /** Dòng/BST và nhãn sở hữu — đổi nhãn thì bỏ lựa chọn không còn hợp lệ (B3, T04.9). */
  owned?: { lines: OwnedOption[]; cols: OwnedOption[] };
}

interface CatalogNav {
  /** Trạng thái lọc hiện hành, đã tính cả lựa chọn vừa bấm mà máy chủ chưa trả về (lạc quan). */
  state: CatalogParams;
  go: (patch: Partial<CatalogParams>, opts?: GoOptions) => void;
  occasion: Occasion;
  goToOccasion: (dip: Occasion, href: string) => void;
  /** URL đầy đủ của trang hiện hành cho một trạng thái lọc: `path` + truy vấn + tham số giữ lại + neo. */
  hrefFor: (state: CatalogParams, hash?: string) => string;
  pending: boolean;
}

const Ctx = createContext<CatalogNav | null>(null);

/**
 * Một nguồn duy nhất cho trạng thái lọc trên URL (B9), dùng chung cho thanh cửa hàng/tìm mã và
 * thanh lọc để hai nơi không ghi đè lên nhau khi người dùng thao tác nhanh.
 * Đổi bộ lọc bỏ phân trang ("tải thêm"); khi URL thật đổi thì đồng bộ lại.
 */
export function CatalogNavProvider({
  params,
  path = "/",
  keep = "",
  children,
}: {
  params: CatalogParams;
  /** Đường dẫn trang đang dựng URL: `"/"` (danh mục) hoặc `"/phan-tich"`. */
  path?: string;
  /** Truy vấn thêm luôn nối vào URL (không có `?`/`&` đầu), ví dụ `"nhom=line"`. */
  keep?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [occasion, setOccasion] = useOptimistic(params.dip);
  const key = JSON.stringify([buildCatalogQuery(params), params.defaults, params.showSales]);
  const [state, setState] = useState(params);
  const [prevKey, setPrevKey] = useState(key);
  if (key !== prevKey) {
    setPrevKey(key);
    setState(params);
  }

  const hrefFor: CatalogNav["hrefFor"] = (s, hash = "") => {
    const q = buildCatalogQuery(s);
    const query = keep ? (q ? `${q}&${keep}` : `?${keep}`) : q;
    return `${path}${query}${hash}`;
  };

  const go: CatalogNav["go"] = (patch, opts = {}) => {
    let next: CatalogParams = { ...state, ...patch, n: patch.view ? state.n : PAGE_SIZE };
    if (patch.store !== undefined || patch.kv !== undefined)
      next.all = Boolean(next.store || next.kv) && scopedAll(state);
    if (patch.brand !== undefined && opts.owned) {
      next = pruneInvalidSelections(next, opts.owned.lines, opts.owned.cols);
    }
    if (next.photo && PHOTO_HIDDEN_SORTS.includes(next.sort)) next.sort = "sku";
    setState(next);
    const url = hrefFor(next, opts.hash);
    const scroll = Boolean(opts.hash);
    startTransition(() => {
      if (opts.mode === "push") router.push(url, { scroll });
      else router.replace(url, { scroll });
    });
  };

  const goToOccasion: CatalogNav["goToOccasion"] = (dip, href) => {
    startTransition(() => {
      setOccasion(dip);
      router.push(href, { scroll: false });
    });
  };

  return (
    <Ctx.Provider value={{ state, go, occasion, goToOccasion, hrefFor, pending }}>
      {children}
    </Ctx.Provider>
  );
}

export function useCatalogNav(): CatalogNav {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCatalogNav phải nằm trong CatalogNavProvider");
  return v;
}
