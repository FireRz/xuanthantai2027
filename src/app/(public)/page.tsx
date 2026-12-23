import { viewerSettings, viewerParams } from "@/server/services/viewer-sales";
import { BackToTop } from "@/components/catalog/back-to-top";
import { Suspense } from "react";
import { Banner } from "@/components/catalog/banner";
import { CatalogSection } from "@/components/catalog/catalog-section";
import { FilterSection } from "@/components/catalog/filter-section";
import { CatalogNavProvider } from "@/components/catalog/catalog-nav";
import { OccasionTabs } from "@/components/catalog/occasion-tabs";
import {
  ProductDetailFallback,
  ProductDetailSection,
} from "@/components/catalog/product-detail-section";
import { ResultsFade } from "@/components/catalog/results-fade";
import { ProductGridSkeleton } from "@/components/catalog/product-grid";
import { SiteFooter } from "@/components/catalog/site-footer";
import { StoreBar } from "@/components/catalog/store-bar";
import { ViewToggle } from "@/components/catalog/view-toggle";
import {
  buildCatalogQuery,
  parseCatalogParams,
  pruneInvalidSelections,
  type RawSearchParams,
} from "@/lib/catalog-params";
import { prisma } from "@/server/db";
import { listOwnedOptions } from "@/server/services/catalog";

// Danh mục đọc dữ liệu mới nhất ở mỗi lần xem (SL thay đổi sau mỗi lần nhập).
export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const { defaults, showSales } = await viewerSettings();
  const parsed = parseCatalogParams(await searchParams, defaults);
  const [owned, stores] = await Promise.all([
    listOwnedOptions(),
    prisma.store.findMany({
      where: { active: true },
      select: { code: true, name: true, region: true },
      orderBy: { code: "asc" },
    }),
  ]);
  // Link cũ/gõ tay có dòng, BST không thuộc nhãn đang chọn (hoặc đã ẩn) → bỏ lựa chọn đó (T04.9).
  const params = await viewerParams(
    pruneInvalidSelections(parsed, owned.lines, owned.cols),
    showSales,
  );
  // Đổi tham số thì hiện khung chờ (skeleton) trong lúc tải danh sách mới.
  // Mở/đóng popup (?sp=) không làm tải lại danh sách nên không đưa `sp` vào khóa.
  // "Xem thêm" (`n`) cũng không đưa vào khóa: giữ danh sách cũ trên màn hình trong lúc tải thêm,
  // nếu không khung chờ làm trang ngắn lại và trình duyệt kéo về đầu trang.
  const key = buildCatalogQuery({ ...params, sp: null, n: undefined });

  return (
    <CatalogNavProvider params={params}>
      <Banner occasion={params.dip} />
      <OccasionTabs params={params} />
      <StoreBar stores={stores} />
      <main className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <section id="san-pham" className="scroll-mt-24 pt-8 md:pt-10" aria-labelledby="sp-heading">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2
              id="sp-heading"
              className="font-display text-navy min-w-0 text-xl font-semibold md:text-2xl"
            >
              Tất cả sản phẩm
            </h2>
            <ViewToggle params={params} />
          </div>
          {/* Chừa chỗ cho bộ lọc lúc đang tải (tránh trang nhảy): điện thoại chỉ một hàng Lọc + Sắp xếp. */}
          <div className="mb-5 min-h-11 md:min-h-20">
            <Suspense fallback={null}>
              <FilterSection params={params} />
            </Suspense>
          </div>
          <ResultsFade>
            <Suspense
              key={`p${key}`}
              fallback={
                params.view === "list" ? (
                  <div
                    role="status"
                    aria-label="Đang tải sản phẩm"
                    className="shimmer bg-gold-soft h-96 rounded-xl"
                  />
                ) : (
                  <ProductGridSkeleton />
                )
              }
            >
              <CatalogSection params={params} />
            </Suspense>
          </ResultsFade>
        </section>
      </main>
      {/* Khóa cố định: chuyển SP trước/sau trong popup (transition) giữ popup cũ trên màn hình,
          không nháy khung chờ, ProductDialog không gắn lại. Mở popup lần đầu vẫn hiện khung chờ. */}
      {params.sp && (
        <Suspense key="sp" fallback={<ProductDetailFallback />}>
          <ProductDetailSection sku={params.sp} params={params} />
        </Suspense>
      )}
      <BackToTop />
      <Suspense fallback={null}>
        <SiteFooter params={params} />
      </Suspense>
    </CatalogNavProvider>
  );
}
