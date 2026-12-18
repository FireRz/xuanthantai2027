# Xuất số lượng trên Windows

Chạy từ thư mục gốc dự án có Node 22 và các gói đã cài. Bộ xuất chỉ tạo tệp cục bộ, không dùng DB, không gửi dữ liệu. Dùng thư mục đầu ra riêng có quyền truy cập hạn chế vì bản sao nguồn chứa dữ liệu kinh doanh.

```powershell
node --max-old-space-size=4096 --import tsx scripts/auto-feed/main.ts --dry-run --out D:\AutoFeed\thu
node --max-old-space-size=4096 --import tsx scripts/auto-feed/main.ts
```

Lệnh đầu tạo đủ kết quả thử và giữ nguyên latest. Lệnh sau cập nhật latest khi thành công. Đợi ít nhất 60 giây để kiểm tra kích thước và giờ sửa trước khi sao chép. Chỉ phân tích bản sao. JSZip đọc XML theo luồng, Bán chỉ giải mã ô A/B/C/M/P và chuỗi tham chiếu tương ứng. Không chạy VBA hay làm mới Pivot. ExcelJS ghi tệp và bộ nhập web đọc lại với mã từ bản xuất Quản trị.

## Đọc kết quả

- Mở `out/YYYY-MM-DD/<runId>/report.md` để xem tổng, số dòng và rà **tất cả kho**, kể cả kho trống. Dòng **DỪNG** hoặc mã thoát khác 0 yêu cầu xem lỗi, không dùng kỳ cũ như số hôm nay. Xem nhật ký `out/YYYY-MM-DD.jsonl` và `manifest.json` để tra tệp, SHA-256 bản sao, thời gian, dòng lọc, tổng trước/sau. Tệp ngoài mẫu chỉ được ghi tên và lý do bỏ qua.
- Đặt toàn bộ file hiện hành, Về cộng H cả 1000 và 5000 từ 01/2026 qua các năm, Bán cộng P có dấu kênh 10 và 20 từ đầu năm, Tồn ZF01/ZT01 tính K+L+M. Kho trống được tính. Tên kho có “bảo hành” hoặc “mua lại”, “TTBH”, “BH (Nhận)” hoặc “BH (Trả)” được loại kể cả khác dấu, khoảng trắng, dấu nối và hoa thường. Kiểm tra cả tên viết tắt trên bảng kho.
- Cảnh báo khi Đặt hoặc Về tháng hiện tại cũ hơn 48 giờ, Về dương thiếu ngày GR hoặc không thấy từ khóa kho. Bán/Tồn phải sửa hôm nay (UTC+7). Thiếu nhóm/tháng, trùng khác hash, sai cấu trúc, Bán rỗng hoặc chưa có file năm mới đều giữ latest. Khi file đang thay đổi, chạy lại khi ổn định. Mtime không chứng minh Pivot đã làm mới.
- `can-duyet.csv` gộp mã khác 17 ký tự theo nguồn, số dòng và tổng lượng. Nhập CSV dưới dạng văn bản để giữ số 0 đầu. Material dài đúng 17 được cộng mọi size theo 13 ký tự đầu và xuất nguyên mã SKU web. Nếu hai SKU trùng 13 ký tự đầu thì dừng để rà soát. Không làm tròn hay đổi dấu. Ngưỡng bất thường áp dụng cho dòng trong phạm vi nhập, tổng từng cặp xuất luôn phải là số nguyên 0–2 tỷ. Số âm hoặc lẻ ngoài danh mục được cảnh báo riêng.
- Chỉ dùng `import.xlsx` đã kiểm tra. Mỗi lượt được đổi tên thư mục nguyên tử, `latest.xlsx` và `latest-report.md` thay từng tệp riêng. Nếu mất điện khi ghi, đối chiếu với thư mục lượt chạy và sự kiện published. Kiểm tra thư mục tạm .tmp- nếu tiến trình bị ngắt cứng.

## Nhập trên web

Vào **Quản trị → Xuất dữ liệu → Tải file Excel**, lưu bản mới tại webExportPath. Thiếu file, sai mẫu hoặc danh mục rỗng sẽ dừng. Chỉ dùng SKU trong SanPham và hợp các cửa hàng từ DanhMuc và SoLuong, kể cả cửa hàng ẩn có số liệu. Xuất lại ngay khi thêm hoặc ẩn sản phẩm, cửa hàng vì bộ xuất chỉ biết trạng thái tại thời điểm tải. Mặc định cảnh báo sau 14 ngày. Xem unmatched.csv để rà plant lạ và unknown-skus.csv để rà SKU ngoài danh mục ở cửa hàng đã biết. Mục **Bỏ qua có chủ đích** tổng hợp các plant trong ignoredPlants (mặc định kho DC 1011 và 14 plant đã đóng cửa, lý do trong ignoredPlantReasons) sau lọc loại vật tư, kho và dòng tổng, chỉ tính Material dài 17. Các plant này không xuất kể cả dòng 0.

Tại Nhập Excel, chọn file và **không bật Thay toàn bộ theo cửa hàng**. Xem trước các cặp về 0 trước khi áp dụng. Bộ xuất ghi rõ bốn số 0 cho cặp trong SoLuong hoặc lần xuất thành công gần nhất nếu nay không còn lượng và cả hai mã vẫn thuộc phạm vi. Lần đầu chỉ dùng SoLuong. Mỗi manifest lưu exportedPairs. Giữ nguyên latest.xlsx trong cùng thư mục out vì đây là mốc nguyên tử để đọc lại các cặp lần trước. Chạy thử và lượt lỗi không đổi mốc này.

## Cấu hình và lịch

Tùy chọn tạo `D:\AutoFeed\config.json` UTF-8 với các trường cần đổi. Giá trị mặc định như sau.

```json
{
  "webExportPath": "D:/AutoFeed/web-report.xlsx",
  "orderFile": "E:/BI INCENTIVE/FACT/FACT_BPH/FACT_BPH UPDATE.xlsx",
  "receiptDir": "E:/BI INCENTIVE/FACT/FACT_NHẬP",
  "saleDir": "E:/BI INCENTIVE/FACT/FACT_SALE/2026",
  "stockFile": "E:/ZMMR0023/ZMMR0023.xlsx",
  "out": "D:/AutoFeed/out",
  "materialTypes": ["ZF01", "ZT01"],
  "ignoredPlants": ["1011","1226","1261","1321","1341","1349","1453","1533","1589","1593","1606","1616","1625","1633","1636"],
  "staleDays": 2,
  "webExportMaxDays": 14,
  "maxAnomalies": 0,
  "time": "08:05",
  "cutoff": "10:15",
  "timeoutMinutes": 14
}
```

Chỉ lọc kho theo mô tả từng dòng. Xóa khóa cũ excludedLocations nếu có trong cấu hình. File Bán luôn là `<năm>.xlsm` trong saleDir. NHẬP duyệt cả NHẬP_NO update.

Chỉ sau duyệt mới chạy `scripts\auto-feed\register-task.ps1` trên máy UTC+7. S4U cho phép chạy khi chưa đăng nhập với ổ cục bộ, dùng `-Interactive` nếu cần phiên đăng nhập. Có thể xem trước với `-WhatIf`. Gỡ bằng `scripts\auto-feed\unregister-task.ps1`. Đăng ký lại khi đổi giờ. Lịch chạy bù khi lỡ, chống chồng theo tác vụ và khóa trong out, thử lại sau lỗi mỗi 15 phút tối đa 9 lần. Có lượt chốt 10:15 vì lần thứ 9 theo khoảng đều sẽ quá giờ. Sau giờ chốt chỉ cho chạy bù nếu chưa có lượt theo lịch trong ngày. Đã xuất thành công thì các lượt lịch còn lại bỏ qua. Xem lỗi trong JSONL nếu chưa thành công, chạy tay được ngoài khung giờ.
