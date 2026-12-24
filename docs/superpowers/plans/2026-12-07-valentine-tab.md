# Tab Valentine — kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web hiện tại có hai tab Xuân Thần Tài và Valentine, mỗi tab chỉ hiển thị và tính số liệu của sản phẩm thuộc dịp đó.

**Architecture:** Thêm enum `occasion` cho `product` (mặc định `THAN_TAI`). Thêm `dip` vào `CatalogParams` và luôn lọc theo nó trong `buildWhere`, nên danh sách, bộ đếm, popup, phân tích và xuất Excel đi theo cùng một đường.

**Tech Stack:** Next.js 15.5 (App Router), React 19, Prisma 6 + Postgres, Zod 4, ExcelJS, Vitest, Playwright, Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-07-valentine-tab-design.md`

## Global Constraints

- **NGUY HIỂM:** `.env` có `DATABASE_URL_UNPOOLED` trỏ tới database thật (Neon). Prisma migrate dùng biến này. KHÔNG chạy `npm run db:migrate`, `db:deploy`, `db:studio` hay `prisma migrate …` nếu chưa đặt cả `DATABASE_URL` và `DATABASE_URL_UNPOOLED` là `postgresql://postgres:postgres@localhost:5432/xtt`. `npm run test:integration` an toàn (tự ghi đè cả hai).
- Làm trên nhánh `valentine-tab` tách từ `main`, commit theo từng task. Không push, merge, deploy. Không `git add -A` (chỉ add file của task; thêm spec, plan và ảnh banner ở commit đầu).
- Không thêm dependency mới. Chữ giao diện bằng tiếng Việt, theo quy ước code sẵn có.
- Mỗi mã chỉ thuộc một dịp. Không gộp số liệu hai dịp ở bất cứ đâu trên trang xem và phân tích.
- Mặc định `THAN_TAI`; URL cũ không có `dip` phải chạy như trước. URL Valentine: `?dip=valentine`.
- Chạy test xong phải tắt `db:local`, dev server và tiến trình postgres con (cổng 5432, 3100).

## Review Focus

1. File Excel cũ (không có cột "Dịp") nhập lại → sản phẩm Valentine vẫn là Valentine. (Task 4)
2. Sửa sản phẩm mà dữ liệu gửi lên không có `occasion` → giữ nguyên dịp. (Task 3)
3. "Xóa lọc" ở tab Valentine → vẫn ở tab Valentine. (Task 2)
4. Ô "Dịp" gõ lệch hoa/thường, thừa khoảng trắng, Unicode tổ hợp → vẫn nhận; giá trị lạ → báo lỗi dòng. (Task 4)
5. Banner Valentine ở bề rộng máy tính bảng (768px) → không bị cắt chữ. (Task 2)

---

### Task 1: Dữ liệu và lọc theo dịp

**Files:**
- Create: `src/lib/occasion.ts`, `prisma/migrations/20261207000000_product_occasion/migration.sql`
- Modify: `prisma/schema.prisma`, `src/lib/catalog-params.ts`, `src/server/services/{catalog-filter,catalog,catalog-facets,analytics,export}.ts`
- Test: `tests/unit/catalog-params.test.ts`, `tests/integration/catalog-occasion.test.ts` (mới)

**Interfaces — Produces:**
```ts
// src/lib/occasion.ts
export const OCCASIONS = ["THAN_TAI", "VALENTINE"] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const OCCASION_TAB_LABELS: Record<Occasion, string>;   // "Xuân Thần Tài" | "Valentine"
export const OCCASION_TITLES: Record<Occasion, string>;       // "Xuân Thần Tài 2027" | "Valentine 2027"
export const OCCASION_SHEET_LABELS: Record<Occasion, string>; // "Thần Tài" | "Valentine"
/** So khớp bằng normalizeText; nhận "Thần Tài", "Xuân Thần Tài", "Valentine"; khác → null. */
export function parseOccasionCell(raw: string): Occasion | null;
```
- `CatalogParams.dip: Occasion` (bắt buộc). `parseCatalogParams`: `dip=valentine` → `VALENTINE`, mọi giá trị khác → `THAN_TAI`. `buildCatalogQuery`: chỉ ghi `dip=valentine` khi là `VALENTINE`, ghi SAU CÙNG (sau `n`).
- `FilterInput`, `ListParams`, `FacetParams`, `AnalyticsParams`, tham số `viewerList` nhận `dip?: Occasion`; thiếu = `THAN_TAI`.
- `ViewerExport.dip: Occasion`.
- Prisma: `enum Occasion { THAN_TAI VALENTINE  @@map("occasion") }`, `Product.occasion Occasion @default(THAN_TAI)`.

- [ ] **Step 1: Viết test thất bại**

Unit (`catalog-params.test.ts`):
```ts
it("đọc và ghi tham số dịp", () => {
  expect(parseCatalogParams({}).dip).toBe("THAN_TAI");
  expect(parseCatalogParams({ dip: "abc" }).dip).toBe("THAN_TAI");
  expect(parseCatalogParams({ dip: "valentine" }).dip).toBe("VALENTINE");
  expect(buildCatalogQuery({ dip: "THAN_TAI" })).toBe("");
  expect(buildCatalogQuery({ dip: "VALENTINE" })).toBe("?dip=valentine");
});
```
Integration (`catalog-occasion.test.ts`, dùng `resetDb`, `makeBrandTree`): tạo SP `TT1` (mặc định) và `VL1` (`occasion: "VALENTINE"`), một cửa hàng, SL đặt TT1=5, VL1=7. Khẳng định:
- `listProducts` không `dip` → chỉ `TT1`; `dip: "VALENTINE"` → chỉ `VL1`.
- `getFacetCounts` với `VALENTINE`: `total` = 1, đếm của nhãn = 1, đếm của cửa hàng = 1.
- `getAnalyticsSummary` với `VALENTINE`: `ordered` = 7; `getGroupBreakdown(…, "store")` ra `ordered` = 7.
- `getProductNeighbors` cho `VL1`: `total` = 1.
- `viewerList` với `VALENTINE`: chỉ `VL1`, `dip` = `VALENTINE`.

- [ ] **Step 2: Chạy, thấy fail** — `npm run test:unit`, rồi `npm run db:local` (nền) và `npm run test:integration`.
- [ ] **Step 3: Cài đặt.** Migration viết tay:
```sql
CREATE TYPE "occasion" AS ENUM ('THAN_TAI', 'VALENTINE');
ALTER TABLE "product" ADD COLUMN "occasion" "occasion" NOT NULL DEFAULT 'THAN_TAI';
```
Chạy `npx prisma generate`. Trong `buildWhere`, luôn thêm `p.occasion = ${f.dip ?? "THAN_TAI"}::occasion` (không bỏ qua theo `omit`). `getFacetCounts` tự dựng object `filters` nên phải chép `dip` vào đó.
- [ ] **Step 4: Chạy lại** `npm run typecheck && npm run test:unit && npm run test:integration` → PASS, test cũ không đổi kỳ vọng.
- [ ] **Step 5: Commit** — `Dịp bán hàng: thêm trường occasion và lọc theo dịp`

### Task 2: Trang xem, phân tích, xuất Excel người xem

**Files:**
- Create: `src/components/catalog/occasion-tabs.tsx`, `public/brand/valentine-banner-2400x900.webp`, `public/brand/valentine-banner-2400x640.webp`
- Modify: `src/app/(public)/page.tsx`, `src/app/(public)/phan-tich/page.tsx`, `src/components/catalog/{banner,catalog-section}.tsx`, `src/server/export/viewer-workbook.ts`, `src/app/api/export/route.ts`
- Test: `tests/unit/occasion-tabs.test.ts` (mới), `tests/integration/export-viewer.test.ts`, `tests/e2e/occasion.spec.ts` (mới)

**Interfaces:**
- Consumes: Task 1.
- Produces:
```ts
export function occasionHref(params: CatalogParams, dip: Occasion, path?: string, keep?: string): string;
export function OccasionTabs(props: { params: CatalogParams; path?: string; keep?: string }): JSX.Element;
export function Banner(props: { occasion: Occasion }): JSX.Element;
export function viewerFileName(scope, at: Date, dip?: Occasion): string;
```

**Quy tắc:**
- `occasionHref` giữ `store`, `kv`, `all`, `view`, `sort`, `photo`; bỏ `brand/line/col/mat/typ/pr`, `q`, `sp`, `n`.
- Tabs: hai `Link` lớn (cao ≥ 44px) trong `nav aria-label="Dịp"`, tab đang chọn có `aria-current="page"`; `data-testid="occasion-tabs"`. Trang chủ: giữa `Banner` và `StoreBar`, không sticky. Phân tích: giữa header và `StoreBar`, `path="/phan-tich"`, `keep` như `CatalogNavProvider`.
- Banner Valentine: tạo WebP từ `docs/brand/banner_valentine_2048x768.png` bằng `sharp` có sẵn trong `node_modules` (≤ 400 KB). `header` giữ `aspect-[8/3] w-full` ở mọi bề rộng (`lg:max-h-[640px]` như banner Tết), ảnh `fill priority unoptimized object-cover`, `h1` `sr-only` "Valentine 2027", giữ `WaveEdge`. Không chữ phủ, không `BannerFx`. Banner Tết giữ nguyên.
- Giữ `dip` ở mọi link tự dựng từ đầu: `clearHref` trong `catalog-section.tsx`, link `analytics-clear`, link "Danh mục" ở header phân tích.
- Phụ đề header phân tích dùng `OCCASION_TITLES[params.dip]`.
- Excel người xem: tiêu đề `Danh sách sản phẩm — ${OCCASION_TITLES[dip]}`; tên file Valentine `danh-sach-san-pham_valentine_<phạm vi>_<thời điểm>.xlsx`, Thần Tài giữ tên cũ.

- [ ] **Step 1: Viết test thất bại**
```ts
// unit
const p = parseCatalogParams({ store: "S1", view: "list", xem: "hinh", q: "AB", brand: UUID, sp: "X1" });
expect(occasionHref(p, "VALENTINE")).toBe("/?store=S1&view=list&xem=hinh&dip=valentine"); // thứ tự theo buildCatalogQuery
expect(occasionHref(parseCatalogParams({ dip: "valentine" }), "THAN_TAI")).toBe("/");
expect(occasionHref(parseCatalogParams({}), "VALENTINE", "/phan-tich", "nhom=line")).toBe("/phan-tich?dip=valentine&nhom=line");
```
Integration: `viewerFileName(total, at, "VALENTINE")` bắt đầu `danh-sach-san-pham_valentine_`; ô A1 của file Valentine là `Danh sách sản phẩm — Valentine 2027`.

E2E (chỉ đọc, không ghi dữ liệu; chạy ở cả mobile và desktop):
- `/` → tab "Xuân Thần Tài" có `aria-current="page"`; bấm "Valentine" → URL có `dip=valentine`, có heading "Valentine 2027".
- `/?dip=valentine&q=khongco` → bấm "Xóa lọc" → URL vẫn có `dip=valentine`.
- viewport 768×1024, `/?dip=valentine` → tỉ lệ rộng/cao của banner trong khoảng 2.6–2.75.

- [ ] **Step 2: Chạy, thấy fail.**
- [ ] **Step 3: Cài đặt** theo quy tắc trên.
- [ ] **Step 4: Chạy** `npm run typecheck && npm run lint && npm run test:unit && npm run test:integration`, rồi migrate DB dev (đặt hai biến localhost như Global Constraints, `npx prisma migrate deploy`) và `npx playwright test occasion home catalog filters photo-mode export` → PASS.
- [ ] **Step 5: Chụp ảnh** `/?dip=valentine` ở 375, 768, 1280px, tự xem: banner đủ chữ, tab không vỡ.
- [ ] **Step 6: Commit** — `Trang xem: tab Valentine, banner và số liệu theo dịp`

### Task 3: Quản trị sản phẩm

**Files:**
- Modify: `src/lib/validation/product.ts`, `src/server/services/product-admin.ts`, `src/app/(admin)/admin/products/{page,product-form,product-table}.tsx`, `src/app/(admin)/admin/products/[id]/page.tsx`
- Test: `tests/integration/product-service.test.ts`, `tests/integration/product-admin-list.test.ts`

**Interfaces:**
- Consumes: `OCCASIONS`, `Occasion`, `OCCASION_SHEET_LABELS`.
- Produces: `createProductSchema.occasion` mặc định `THAN_TAI`; `updateProductSchema.occasion` optional (KHÔNG có default); `AdminProductQuery.occasion?: Occasion`; `ProductFormValues.occasion: Occasion`; `ProductRow.occasion: Occasion`.

- [ ] **Step 1: Viết test thất bại:** tạo không có `occasion` → `THAN_TAI`; tạo `VALENTINE` lưu đúng; `updateProduct` không gửi `occasion` cho SP Valentine → vẫn `VALENTINE`; `occasion: "TET"` → lỗi `PRODUCT_INVALID`; `listAdminProducts({ occasion: "VALENTINE" })` chỉ trả SP Valentine.
- [ ] **Step 2: Chạy, thấy fail.**
- [ ] **Step 3: Cài đặt.** Form: select "Dịp" (`name="occasion"`) cạnh Nhãn hàng. Danh sách: bộ lọc "Dịp" (`?dip=THAN_TAI|VALENTINE`, mặc định Tất cả, giữ qua phân trang), cột "Dịp", sửa `colSpan` của dòng trống cho đủ số cột.
- [ ] **Step 4: Chạy** `npm run typecheck && npm run test:integration` và `npx playwright test admin-products` → PASS.
- [ ] **Step 5: Commit** — `Quản trị: chọn và lọc sản phẩm theo dịp`

### Task 4: Excel nhập / xuất quản trị và tài liệu

**Files:**
- Modify: `src/lib/excel-template.ts`, `src/server/import/analyze.ts`, `src/server/services/{import,import-apply,export-admin}.ts`, `src/server/export/admin-workbook.ts`, `docs/user-guide.md`, `PROJECT.md`
- Test: `tests/unit/{excel-template,import-analyze}.test.ts`, `tests/integration/{import-apply,export-admin}.test.ts`

**Interfaces:**
- Consumes: `parseOccasionCell`, `OCCASION_SHEET_LABELS`.
- Produces: `ProductKey` có `"occasion"` (cột "Dịp", `requiredColumn: false`, thêm CUỐI `PRODUCT_COLUMNS`); `LIST_COLUMNS` thêm `occasion` ở CUỐI; `RefProduct.occasion`, `ProductValues.occasion: Occasion`; `ProductSheetRow.occasion: string`.

- [ ] **Step 1: Viết test thất bại:**
  - File không có cột "Dịp", SP Valentine đang có → 0 thay đổi, vẫn Valentine.
  - Ô trống: SP đang có giữ nguyên; SP mới = `THAN_TAI`.
  - `" valentine "`, `"THẦN TÀI"`, `"Thần Tài".normalize("NFD")` đều nhận; `"Tết"` → lỗi ở cột "Dịp": `Dịp phải là Thần Tài hoặc Valentine`.
  - Áp dụng: tạo SP mới Valentine và đổi SP cũ sang Valentine đều ghi đúng.
  - Xuất quản trị rồi nhập lại có cả hai dịp → 0 lỗi, 0 thay đổi.
- [ ] **Step 2: Chạy, thấy fail.**
- [ ] **Step 3: Cài đặt.** Help của cột: `Tùy chọn. Thần Tài hoặc Valentine. Để trống = giữ nguyên (SP mới: Thần Tài).` Ô chọn "Dịp" dùng `errorStyle: "stop"` với thông báo riêng (không dùng câu "hệ thống sẽ tự tạo mới"). Danh sách chọn cố định từ `OCCASION_SHEET_LABELS`. `UPDATE … unnest` trong `import-apply.ts` truyền `text[]` rồi ép `::occasion`.
- [ ] **Step 4:** Thêm đoạn ngắn về tab Valentine và cột "Dịp" vào `docs/user-guide.md`; trong `PROJECT.md` ghi BR-20 nay có hai dịp (dẫn tới spec).
- [ ] **Step 5: Chạy toàn bộ** `npm run typecheck && npm run lint && npm test && npm run build` và `npm run test:e2e` → PASS (ghi rõ ca nào fail sẵn trên `main`). Tắt mọi tiến trình nền.
- [ ] **Step 6: Commit** — `Excel quản trị: cột Dịp`
