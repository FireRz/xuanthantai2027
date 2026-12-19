# Xuân Thần Tài 2027

Website bộ sưu tập trang sức mùa Xuân Thần Tài — xem [PROJECT.md](PROJECT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TASKS.md](TASKS.md).

Stack: Next.js 15 (App Router) + TypeScript · Tailwind + shadcn/ui · Prisma + Postgres (Neon) · Vercel Blob · Vitest + Playwright.

## Chạy cục bộ

Yêu cầu: Node.js ≥ 20, npm. Postgres lấy theo **một trong hai** cách dưới.

```bash
npm install
cp .env.example .env          # sửa nếu cần
```

**Postgres — cách 1 (có Docker):**

```bash
docker compose up -d          # tạo DB xtt và xtt_test ở cổng 5432
```

**Postgres — cách 2 (không Docker, Windows/macOS/Linux):**

```bash
npm run db:local              # giữ cửa sổ này mở trong lúc dev
```

Binary Postgres không chạy được từ đường dẫn có dấu tiếng Việt, nên script chép binary và dữ liệu vào `~/.xuan-than-tai` (đặt `LOCAL_PG_HOME` trong `.env` để đổi chỗ, ví dụ ổ khác). Tắt bằng Ctrl+C.

**Tạo bảng, dữ liệu mẫu, chạy web:**

```bash
npm run db:migrate            # áp dụng migration
npm run seed                  # 3 nhãn, 5 chất liệu, 10 cửa hàng, 200 SP (chạy lại không lỗi)
npm run dev                   # http://localhost:3000
```

Seed quy mô lớn để đo hiệu năng (3.000 SP × 100 cửa hàng = 300.000 dòng SL, ~10 giây):

```bash
npm run seed:large
```

## Kiểm thử

| Lệnh                       | Nội dung                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run lint`             | ESLint                                                                                     |
| `npm run typecheck`        | TypeScript                                                                                 |
| `npm run test:unit`        | Vitest — `tests/unit`                                                                      |
| `npm run test:integration` | Vitest — `tests/integration`, dùng DB `TEST_DATABASE_URL` (bị xóa trắng mỗi lần chạy) |
| `npm test`                 | Cả unit + integration                                                                      |
| `npm run test:e2e`         | Playwright, 2 viewport: mobile 375px và desktop 1280px                                     |

Lần đầu chạy E2E: `npx playwright install chromium`.

## Cấu trúc chính

- `prisma/schema.prisma`, `prisma/migrations/` — mô hình dữ liệu (ARCHITECTURE §4); CHECK ≥ 0, unique mã SP không phân biệt hoa/thường và view `product_totals` nằm trong SQL migration.
- `src/lib/metrics.ts` — công thức Còn thiếu / Tỷ lệ về (ADR-007), dùng chung toàn hệ thống.
- `src/server/repositories/visibility.ts` — điều kiện "SP hiển thị được" (ARCHITECTURE §4.2).
- `src/server/storage/blob.ts` — adapter Vercel Blob.

## Triển khai

Vercel + Neon + Blob — xem [docs/deploy.md](docs/deploy.md).

## Nhập tự động từ Windows

Biến động giảm trên 10% toàn hệ thống hoặc 20% từng cửa hàng được ghi cảnh báo trong **Quản trị → Nhập tự động** và vẫn áp dụng nếu dữ liệu hợp lệ. Lịch Windows dùng Outlook trên máy để gửi thư khi có cảnh báo hoặc lỗi. Đặt `notifyEmail` trong `D:\AutoFeed\upload.json`, xem [nhật ký và cách cấu hình](scripts/auto-feed/README.md).

Mặc định không gửi. Dùng Node 22, chạy từ thư mục gốc dự án. Bộ xuất giai đoạn 1 tạo thư mục theo ngày và runId chứa `import.xlsx` và `manifest.json`. Lệnh upload chỉ gửi SoLuong và thông tin đối chiếu đã rút gọn, bỏ đường dẫn máy và tệp nguồn.

1. **Tạo mới hoặc xoay token** bằng tài khoản Windows chạy lịch. Lệnh sau ghi đè credential chung `XTT-AutoFeed` của tài khoản đó. Nếu đã tạo, dùng lại tệp hash hiện có. Khi đổi tài khoản, tạo lại và cập nhật hash phía web. Giới hạn quyền sửa script và cấu hình cho tài khoản tin cậy.

   ```powershell
   $hash = powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\auto-feed\setup-token.ps1
   if ($LASTEXITCODE -ne 0 -or $hash -cnotmatch '^[a-f0-9]{64}$') { throw 'Không tạo được token' }
   Set-Content -LiteralPath D:\AutoFeed\token-sha256.txt -Value $hash -Encoding ascii -NoNewline
   ```

2. **Chỉ sau khi duyệt phát hành**, kiểm tra đúng dự án Vercel và sao lưu DB. Trong thư mục đã liên kết với dự án, chạy lệnh dưới đây. Khi xoay token dùng `vercel env update` thay cho `vercel env add`. Triển khai lại để biến có hiệu lực. Build production sẽ chạy migration. Để thu hồi, xóa biến rồi triển khai lại.

   ```powershell
   Get-Content -Raw D:\AutoFeed\token-sha256.txt | vercel env add AUTO_FEED_TOKEN_SHA256 production
   ```

3. Tạo `D:\AutoFeed\upload.json` riêng với nội dung `{"url":"https://TEN-MIEN/api/auto-feed","autoApply":false}`. Thay tên miền bằng máy chủ đã duyệt. Chỉ đổi thành `true` khi cho phép kết nối, kể cả xem thử. Chạy thử trước và đối chiếu với mốc web cùng bộ lọc Power BI. Khi duyệt ghi, dùng lượt xuất mới cùng ngày, không phải lượt dry-run.

   ```powershell
   npx tsx scripts/auto-feed/upload.ts "D:\AutoFeed\out\YYYY-MM-DD\RUN_ID"
   npx tsx scripts/auto-feed/upload.ts "D:\AutoFeed\out\YYYY-MM-DD\RUN_ID_MOI" --apply
   ```

4. Sau lần ghi đầu tiên, xác minh tổng trên web rồi sao chép `import.xlsx` của đúng lượt đã áp dụng thành `D:\AutoFeed\out\last-upload.xlsx`. Lịch AutoFeed 08:05 gọi `main.ts --scheduled`, tự gửi sau khi xuất thành công nếu cấu hình bật. Giữ máy hoạt động và đăng nhập tài khoản đã lưu credential khi lịch dùng chế độ Interactive. Không thêm bước upload thứ hai vào lịch. Xem [hướng dẫn vận hành](scripts/auto-feed/README.md).

5. Xem **Quản trị → Nhập tự động** theo runId. Sau 10:30 giờ Việt Nam, trang cảnh báo nếu chưa ghi thành công. Khi cần khôi phục, tắt gửi trước rồi chọn **Xem trước khôi phục**, rà số cặp và xung đột. Chỉ chọn **Xác nhận khôi phục** khi đã duyệt. Cặp mới chưa đổi sẽ bị xóa, cặp đã sửa sau nhập được giữ lại. Đối chiếu lại mốc trước khi bật lại.

6. **Tắt khẩn cấp** bằng cách đặt `"autoApply":false` trong `D:\AutoFeed\upload.json`. Bước xuất cục bộ vẫn chạy. Để khóa phía máy chủ, xóa `AUTO_FEED_TOKEN_SHA256` ở Production rồi triển khai lại. Để xoay token, tắt gửi, làm lại bước 1 và 2, kiểm tra xem thử trước khi cho phép lịch ghi.
