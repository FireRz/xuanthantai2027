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
import { CatalogHeading } from "@/components/catalog/catalog-heading";
import {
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
  return (
    <CatalogNavProvider params={params}>
      <Banner occasion={params.dip} />
      <OccasionTabs params={params} />
      <StoreBar stores={stores} />
      <main className="catalog-page mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <section id="san-pham" className="scroll-mt-24 pt-8 md:pt-10" aria-labelledby="sp-heading">
          <CatalogHeading stores={stores} />
          {/* Chừa chỗ cho bộ lọc lúc đang tải (tránh trang nhảy): điện thoại chỉ một hàng Lọc + Sắp xếp. */}
          <div className="mb-5 min-h-11 md:min-h-20">
            <Suspense fallback={null}>
              <FilterSection params={params} />
            </Suspense>
          </div>
          {/* Giữ Suspense ổn định để đổi chế độ không nháy khung chờ hay mất vị trí cuộn. */}
          <ResultsFade className="min-h-[calc(100dvh-var(--store-bar-h,0px))]">
            <Suspense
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
