# Nhiều ảnh cho một sản phẩm — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi SP có tối đa 5 ảnh: ảnh chính `SKU.jpg` như hiện nay + ảnh phụ `SKU_2.jpg` … `SKU_5.jpg`; popup SP hiện đúng số ảnh đã tải, không có ô trống.

**Architecture:** Ảnh chính giữ nguyên ở `product.image_url / thumb_url` (thẻ SP, xuất Excel, vuốt SP không đổi). Ảnh phụ nằm ở bảng mới `product_extra_image` khóa `(product_id, position)` với `position` 2–5, nên tải lại `SKU_3.jpg` là thay đúng ô 3. Trang `/admin/images` đọc hậu tố `_N` trong tên file; popup SP nhận danh sách `gallery` (chỉ gồm ảnh có thật) và hiện dải ảnh nhỏ để chọn khi có từ 2 ảnh.

**Tech Stack:** Next.js 15, Prisma 6 + Postgres, Vercel Blob, Vitest (unit / integration), Playwright.

**Spec:** Yêu cầu của người dùng (20/11/2026): "hiển thị thêm, dự kiến khoảng 5 hình. Vẫn import theo từng SKU, ảnh chính `SKU.jpg`, ảnh phụ `SKU_2.jpg`, `SKU_3.jpg`… Web hiển thị đúng số lượng ảnh được up lên, nếu ít hơn thì không hiển thị, không hiển thị ảnh trống."

## Global Constraints

- Tối đa 5 ảnh / SP: ô 1 = ảnh chính, ô 2–5 = ảnh phụ. Hằng số `MAX_IMAGES = 5` trong `src/lib/image-batch.ts`, dùng chung client + server.
- Tên file: `<mã>.<đuôi>` = ô 1; `<mã>_<N>.<đuôi>` với N = 2…5 = ô N. Không phân biệt hoa/thường (như hiện tại).
- Không có mã SP nào kết thúc bằng `_<số>` (người dùng xác nhận 20/11/2026). Tên file bỏ đuôi có dạng `<gốc>_<số>` → LUÔN là ảnh phụ của `<gốc>`, không bao giờ tra cả chuỗi như một mã.
- Đường dẫn Blob ảnh phụ: `products/<mã>/<N>/image.webp` và `.../thumb.webp` (vẫn nằm trong `products/<mã>/` nên `isProductImageUrl` và `uploadPolicyFor` không phải sửa).
- Không hiện ô ảnh trống: giao diện chỉ dựng từ ảnh có URL.
- Chữ trên giao diện bằng tiếng Việt, giọng như các thông báo sẵn có.

## Review Focus

1. **Mã SP có `_` ở giữa** (vd. `AB_C`): `AB_C.jpg` là ảnh chính, `AB_C_2.jpg` là ảnh phụ ô 2 của `AB_C` — chỉ tách hậu tố khi phần sau dấu `_` CUỐI là số. → test ở Task 2.
2. **Hậu tố ngoài 2–5** (`SKU_1.jpg`, `SKU_6.jpg`, `SKU_02.jpg`): không gắn, báo "không khớp" kèm lý do rõ ràng, không làm hỏng ảnh khác. → test ở Task 2.
3. **Hai file cùng ô** (`SKU_2.jpg` và `SKU_2.png`): cả hai vào "Trùng mã", không gắn file nào; nhưng `SKU.jpg` + `SKU_2.jpg` KHÔNG phải trùng. → test ở Task 2.
4. **Tải lại ít ảnh hơn lần trước** (lần trước 5, lần này 3): ô 4–5 cũ vẫn còn vì tải lên là thay theo ô, không đồng bộ cả bộ → cần nút xóa ảnh phụ ở trang sửa SP. → Task 5.
5. **Chuyển SP trong popup (vuốt / ←→) khi đang chọn ảnh thứ 3**: SP mới phải mở ở ảnh 1, và SP mới chỉ có 1 ảnh thì không còn dải ảnh nhỏ. → test e2e ở Task 4.

---

### Task 1: Bảng ảnh phụ + dịch vụ gắn / xóa ảnh theo ô

**Files:**
- Modify: `prisma/schema.prisma` (thêm model, quan hệ trên `Product`)
- Create: `prisma/migrations/20261120000000_product_extra_image/migration.sql`
- Modify: `src/server/services/product-image.ts`
- Modify: `src/server/services/product-admin.ts:60-73` (`findProductsBySkus`)
- Test: `tests/integration/product-image.test.ts`, `tests/integration/helpers.ts` (`resetDb` phải xóa bảng mới trước `product`)

**Interfaces:**
- Produces:
  - Prisma model `ProductExtraImage { productId, position Int, imageUrl String, thumbUrl String }`, `@@id([productId, position])`, `@@map("product_extra_image")`, quan hệ `Product.extraImages`, `onDelete: Cascade`. Migration thêm `CHECK (position BETWEEN 2 AND 5)`.
  - `productImagePath(sku: string, kind: "image" | "thumb", position = 1): string` → ô 1 giữ `products/<mã>/<kind>.webp`, ô N giữ `products/<mã>/<N>/<kind>.webp`.
  - `attachProductImage(productId: string, imageUrl: string, thumbUrl: string, position = 1)` — ô 1 giữ nguyên hành vi cũ; ô 2–5 upsert dòng `product_extra_image`, rồi xóa file Blob cũ của ô đó. `position` ngoài 1–5 → `DomainError("IMAGE_POSITION_INVALID", "Ô ảnh phải từ 1 đến 5")` và xóa file vừa tải.
  - `removeExtraImage(productId: string, position: number): Promise<void>` — xóa dòng + file Blob; ô không tồn tại thì không làm gì.
  - `SkuLookupRow` thêm `extraPositions: number[]` (các ô 2–5 đang có ảnh, tăng dần).

- [ ] **Step 1: Viết test hỏng** trong `product-image.test.ts`, khối `describe("Ảnh phụ")`:
  - `"gắn ảnh phụ ô 3: lưu dòng product_extra_image, ảnh chính không đổi"` — sau `attachProductImage(p.id, url3img, url3thumb, 3)`: `prisma.productExtraImage.findMany` trả 1 dòng `position: 3`; `product.imageUrl` vẫn `null`.
  - `"thay ảnh phụ ô 3: URL mới, file cũ của ô 3 bị xóa, ô 2 giữ nguyên"` — `deleted.calls.flat()` chỉ chứa 2 URL cũ của ô 3.
  - `"ô 6 bị từ chối và xóa file vừa tải"` — `rejects.toMatchObject({ code: "IMAGE_POSITION_INVALID" })`.
  - `"removeExtraImage xóa dòng và file"`.
  - `"findProductsBySkus trả extraPositions [2, 4]"`.
  - Hàm `url(...)` của test thêm tham số `position` dùng `productImagePath(sku, kind, position)`.
- [ ] **Step 2: Chạy, xác nhận hỏng** — `npm run db:local` (nền) rồi `npx vitest run --project integration tests/integration/product-image.test.ts` → FAIL (`productExtraImage` không tồn tại).
- [ ] **Step 3: Schema + migration** — viết SQL tay theo mẫu các migration cũ (bảng, PK kép, FK `ON DELETE CASCADE`, CHECK), chạy `npx prisma migrate dev` để kiểm tra khớp schema (không sinh migration mới) và `prisma generate`.
- [ ] **Step 4: Cài đặt** `productImagePath`, `attachProductImage(..., position)`, `removeExtraImage`, `extraPositions` (thêm `LEFT JOIN ... array_agg` hoặc truy vấn thứ hai theo `productId IN`). Thêm bảng mới vào `resetDb`.
- [ ] **Step 5: Chạy lại** lệnh Step 2 + `npx vitest run --project integration tests/integration/schema-constraints.test.ts` → PASS.
- [ ] **Step 6: Commit** — `git commit -m "Ảnh phụ: bảng product_extra_image (ô 2–5), gắn/thay/xóa ảnh theo ô"`

### Task 2: Đọc tên file `SKU_N` và xếp ô khi tải hàng loạt

**Files:**
- Modify: `src/lib/image-batch.ts`
- Test: `tests/unit/image-batch.test.ts`

**Interfaces:**
- Consumes: `SkuLookupRow.extraPositions` (Task 1) — `KnownProduct` thêm `extraPositions: number[]`.
- Produces:
  - `export const MAX_IMAGES = 5`
  - `parseImageName(name: string): { sku: string; position: number | null }` — tên bỏ đuôi, viết hoa; không có hậu tố → `sku` = cả chuỗi, `position: 1`; khớp `/^(.+)_(\d+)$/` → `sku` = phần trước, `position` = số nếu chuỗi số thuộc `"2"…"5"` (đúng dạng, không số 0 đầu), ngược lại `null` (= hậu tố sai, gồm cả `_1`, `_6`, `_02`). `skuFromFileName` trả `parseImageName(name).sku`.
  - `candidateSkus(files)` trả `sku` đã tách hậu tố.
  - `BatchEntry` loại `"matched"` thêm `position: number` (1–5); `replaces` = ô đó đã có ảnh (`hasImage` cho ô 1, `extraPositions.includes(n)` cho ô 2–5).
  - Quy tắc xếp: `position === null` → `unmatched`, reason `Ảnh phụ chỉ nhận _2 đến _5`. `sku` không có thật → `unmatched` như cũ. Còn lại → ô `position`. Trùng = cùng (mã, ô).

- [ ] **Step 1: Viết test hỏng** (giữ các test cũ, sửa fixture `KnownProduct` thêm `extraPositions: []`):
  - `"NTT001_2.jpg → ô 2 của NTT001"` — `matched[0]` có `position: 2`, `product.sku: "NTT001"`.
  - `"NTT001.jpg và NTT001_2.jpg không trùng nhau"` — `matched.length === 2`, `duplicates.length === 0`.
  - `"NTT001_2.jpg và NTT001_2.png trùng ô 2"` — `duplicates.length === 2`.
  - `"NTT_2.jpg luôn là ảnh phụ ô 2 của NTT"` — `position: 2`, `product.sku: "NTT"`.
  - `"mã có _ ở giữa: AB_C.jpg → ô 1, AB_C_3.jpg → ô 3 của AB_C"`.
  - `"NTT001_6.jpg, NTT001_1.jpg, NTT001_02.jpg → không khớp với lý do ảnh phụ"` — `unmatched[i].reason === "Ảnh phụ chỉ nhận _2 đến _5"`.
  - `"replaces đúng theo ô"` — SP có `extraPositions: [3]`: `_3` → `replaces: true`, `_2` → `false`.
  - `"candidateSkus tách hậu tố"` — `["A_2.jpg", "A.jpg"]` → `["A"]`.
- [ ] **Step 2: Chạy** `npx vitest run --project unit tests/unit/image-batch.test.ts` → FAIL.
- [ ] **Step 3: Cài đặt** theo Interfaces.
- [ ] **Step 4: Chạy lại** → PASS; `npm run typecheck` → sạch (`findProductsBySkus` đã trả `extraPositions` từ Task 1, `image-batch.tsx` chưa đọc `position` nên chưa vỡ kiểu).
- [ ] **Step 5: Commit** — `"Tải ảnh hàng loạt: đọc hậu tố _2…_5 thành ảnh phụ"`

### Task 3: Nối trang `/admin/images` với ô ảnh

**Files:**
- Modify: `src/lib/image-upload.ts` (`imagePath`, `resizeAndUpload`)
- Modify: `src/app/(admin)/admin/products/actions.ts` (`attachImageAction`)
- Modify: `src/app/(admin)/admin/images/image-batch.tsx`
- Modify: `docs/user-guide.md` (mục tải ảnh: cách đặt tên `SKU_2.jpg`…, tối đa 5, tải lại cùng tên là thay ảnh)
- Test: `tests/e2e/admin-product-image.spec.ts` (đã có luồng batch qua `batch-files`, dòng 133–157)

**Interfaces:**
- Consumes: `productImagePath` dạng đường dẫn (Task 1), `BatchEntry.position` (Task 2).
- Produces:
  - `imagePath(sku, kind, position = 1)` trong `image-upload.ts` cùng quy tắc với `productImagePath` (hai chỗ đang chép nhau — giữ nguyên kiểu chép, sửa cả hai).
  - `resizeAndUpload(file: Blob, sku: string, position = 1)`
  - `attachImageAction(productId, imageUrl, thumbUrl, position = 1)` — `z.number().int().min(1).max(MAX_IMAGES)`.

- [ ] **Step 1:** Sửa `resizeAndUpload`, `attachImageAction`, và vòng tải trong `ImageBatch.start` truyền `entry.position`.
- [ ] **Step 2:** Danh sách "Khớp" ghi chú `→ NTT001 (ảnh 2)` cho ô ≥ 2; ô 1 giữ `→ NTT001`. Ô "SP chưa có ảnh" chỉ trừ mục `position === 1 && !replaces`. Câu cảnh báo thay ảnh giữ nguyên số đếm `replaces`.
- [ ] **Step 3:** Thêm vào dòng hướng dẫn dưới vùng kéo thả: `Ảnh chính: MÃ.jpg · Ảnh phụ: MÃ_2.jpg … MÃ_5.jpg`.
- [ ] **Step 4:** `npm run typecheck && npm run lint && npx vitest run --project unit` → sạch, PASS.
- [ ] **Step 5:** Thêm vào `admin-product-image.spec.ts` test `"tải NTT001_2.jpg hiện 'ảnh 2' trong danh sách Khớp"` (chỉ bước xem trước, không cần Blob thật). Chạy `npx playwright test tests/e2e/admin-product-image.spec.ts` → PASS.
- [ ] **Step 6:** Cập nhật `docs/user-guide.md`. Commit — `"Trang tải ảnh: gắn ảnh phụ theo ô, hướng dẫn đặt tên"`

### Task 4: Popup SP hiện bộ ảnh

**Files:**
- Modify: `src/server/services/product-detail.ts`
- Create: `src/components/catalog/product-gallery.tsx`
- Modify: `src/components/catalog/product-detail-body.tsx:54-70` (thay khối `ImageZoom`)
- Test: `tests/integration/product-detail.test.ts`, `tests/e2e/product-detail.spec.ts`

**Interfaces:**
- Consumes: `Product.extraImages` (Task 1).
- Produces:
  - `ProductDetail.gallery: { imageUrl: string; thumbUrl: string }[]` — ảnh chính (nếu có `imageUrl`) rồi ảnh phụ theo `position` tăng dần; chỉ phần tử có URL. `imageUrl`/`thumbUrl` cũ giữ nguyên (vuốt SP, xuất Excel đang dùng).
  - `ProductGallery({ images, alt, photo }: { images: ProductDetail["gallery"]; alt: string; photo: boolean })` — client component.

- [ ] **Step 1: Test hỏng (integration)** `product-detail.test.ts`:
  - `"gallery: ảnh chính rồi ảnh phụ theo ô, bỏ ô trống"` — SP có ảnh chính + ô 4 + ô 2 → `gallery.map(g => g.imageUrl)` = `[main, o2, o4]`.
  - `"gallery rỗng khi chưa có ảnh nào"` → `[]`.
- [ ] **Step 2:** Chạy `npx vitest run --project integration tests/integration/product-detail.test.ts` → FAIL; thêm `extraImages: { orderBy: { position: "asc" } }` vào `include` và dựng `gallery`; chạy lại → PASS.
- [ ] **Step 3: Test hỏng (e2e)** `product-detail.spec.ts` — dựng dữ liệu bằng `prisma` như `photo-mode.spec.ts:194-205` (URL `https://img.test.invalid/...`), dọn lại ở `afterAll`:
  - `"SP 3 ảnh: dải ảnh nhỏ có đúng 3 nút, bấm nút 3 đổi ảnh lớn và ảnh phóng to"` — `getByTestId("gallery-thumbs").getByRole("button")` có count 3; sau khi bấm nút 3, ảnh trong `ImageZoom` có `src` = URL ô 3 và nút có `aria-pressed="true"`.
  - `"SP 1 ảnh: không có dải ảnh nhỏ"` — `gallery-thumbs` count 0.
  - `"chuyển SP bằng → khi đang ở ảnh 3: SP mới mở ở ảnh 1"` (Review Focus 5).
- [ ] **Step 4: Cài đặt `ProductGallery`:** state `index`, reset khi đổi SP bằng cách đặt `key={d.sku}` ở chỗ gọi. Ảnh lớn = `ImageZoom` + `ProductImage` hiện có với `src = images[index].imageUrl` (giữ `data-hero` / `viewTransitionName` và class `max-w-[30vh]` khi `!photo` như cũ). `images.length === 0` → `ProductImage thumbUrl={null}` (ô "PNJ" như cũ). Chỉ khi `images.length > 1` mới dựng `<div data-testid="gallery-thumbs">` gồm các `<button aria-label="Ảnh {i+1}" aria-pressed>` chứa `thumbUrl`, hàng ngang `overflow-x-auto`, nút ≥ 44px cho cảm ứng. Dải ảnh nằm NGOÀI `ImageZoom` để bấm không mở phóng to.
- [ ] **Step 5:** Chạy `npx playwright test tests/e2e/product-detail.spec.ts tests/e2e/photo-mode.spec.ts` → PASS (photo-mode kiểm tra phóng to và vuốt SP không vỡ). Kiểm tra trên màn 375px: dải ảnh không làm tràn ngang trang và vuốt ngang trên dải không chuyển SP — thêm `[data-testid=gallery-thumbs]` vào danh sách bỏ qua ở `product-swipe.tsx:93` và `:124` (cạnh `store-qty-table`), kèm e2e `"vuốt trên dải ảnh nhỏ không chuyển SP"`.
- [ ] **Step 6: Commit** — `"Popup SP: hiện đủ ảnh chính + ảnh phụ, dải ảnh nhỏ chỉ khi có từ 2 ảnh"`

### Task 5: Trang sửa SP — xem và xóa ảnh phụ

**Files:**
- Modify: `src/app/(admin)/admin/products/[id]/page.tsx` (lấy `extraImages`)
- Modify: `src/app/(admin)/admin/products/image-uploader.tsx`
- Modify: `src/app/(admin)/admin/products/actions.ts` (thêm action)
- Test: `tests/integration/product-actions.test.ts`

**Interfaces:**
- Consumes: `removeExtraImage` (Task 1).
- Produces: `removeExtraImageAction(productId: string, position: number)` — `guarded`, `idSchema`, `z.number().int().min(2).max(MAX_IMAGES)`.
- `ImageUploader` thêm prop `extras: { position: number; thumbUrl: string }[]`.

- [ ] **Step 1: Test hỏng** `product-actions.test.ts`: `"removeExtraImageAction xóa ảnh phụ ô 2"` và `"removeExtraImageAction từ chối ô 1"` (ảnh chính không xóa bằng đường này) — theo mẫu mock auth sẵn có trong file.
- [ ] **Step 2:** Chạy `npx vitest run --project integration tests/integration/product-actions.test.ts` → FAIL; thêm action; chạy lại → PASS.
- [ ] **Step 3:** Dưới ảnh chính trong `ImageUploader`: lưới ảnh phụ (chỉ ô có ảnh), mỗi ảnh nhãn `Ảnh {position}` + nút "Xóa" qua `ConfirmDialog` (`src/components/admin/confirm-dialog.tsx`) rồi `router.refresh()`. Không có ảnh phụ → một dòng chữ `Ảnh phụ: tải ở trang Tải ảnh với tên MÃ_2.jpg … MÃ_5.jpg`.
- [ ] **Step 4:** `npm run typecheck && npm run lint` → sạch. Commit — `"Sửa SP: xem và xóa ảnh phụ"`

### Kết thúc

- [ ] `npm run format:check && npm run typecheck && npm run lint && npm test && npm run test:e2e` → tất cả PASS.
- [ ] Tắt `db:local`, dev server và postgres con (cổng 5432) sau khi test.
