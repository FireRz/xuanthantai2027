# Xuất số lượng trên Windows

## Làm mới BPH trước AutoFeed

Tác vụ riêng `AutoFeed_BPH_Refresh` chạy lúc 06:45 mỗi ngày khi `anhph\admin` đang đăng nhập. Excel dùng phiên SharePoint đã lưu. Nếu nhận cảnh báo đăng nhập, hãy mở bản sao bằng Excel, đăng nhập SharePoint và thử làm mới lại. Kiểm tra `D:\AutoFeed\bph\YYYY-MM-DD.jsonl` và thư báo qua Outlook theo `notifyEmail`. Bước này không gửi dữ liệu lên web.

- Chạy thử bằng `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/auto-feed/refresh-bph.ps1 -DryRun -SourcePath "D:\thu\ban-sao.xlsx"`. Mặc định chỉ giữ kết quả trong thư mục `work` và không gửi thư. Xóa bản thử sau khi kiểm tra.
- Đăng ký bằng `scripts\auto-feed\register-bph-task.ps1` trên Windows PowerShell. Lịch mới **đang tắt**. Chỉ sau khi duyệt chạy thật mới dùng `Enable-ScheduledTask -TaskName AutoFeed_BPH_Refresh`. Khi cần tạm ngừng, dùng `Disable-ScheduledTask -TaskName AutoFeed_BPH_Refresh`.
- Windows giới hạn 20 phút, cho thử lại tối đa hai lần cách 10 phút khi lỗi. Mỗi lượt Excel tối đa 10 phút, dừng lúc 07:04 để kịp dọn trước SAP lúc 07:05. Lượt thử lại thứ hai luôn tới quá muộn nên sẽ bỏ qua trước khi mở Excel. Không chạy bù khi đăng nhập muộn.
- Khi chạy thật, đóng file BPH trước 06:45. Nếu file đang mở, bị sửa trong lúc làm mới, truy vấn lỗi, bảng rỗng hoặc sao lưu lỗi, giữ file gốc. Giảm trên 50% số dòng vẫn thay file và báo qua Outlook. Bản trước nằm trong `D:\AutoFeed\bph\backup` trong 14 ngày. Để khôi phục, tắt lịch, đóng file, lưu riêng bản hiện tại rồi chép bản sao lưu cần dùng về đúng tên file gốc.

## Mỗi sáng

1. Mở `D:\AutoFeed\out\latest-report.md`. Kiểm tra ngày ở đầu báo cáo, số cặp, bốn tổng và các cảnh báo. Nếu ngày chưa phải hôm nay, giữ nguyên dữ liệu trên web. Xem `D:\AutoFeed\out\YYYY-MM-DD.jsonl` và báo cáo của lượt mới nhất trong thư mục ngày. Lịch có thể đang chờ nguồn, lượt chốt bắt đầu lúc 10:15.
2. Khi bật gửi, kiểm tra **Quản trị → Nhập tự động** theo runId và `upload-result.json` trong thư mục lượt chạy. Sự kiện `published` chỉ xác nhận đã xuất file. Sự kiện `uploaded` xác nhận web đã nhận và áp dụng. Nếu thấy `upload-failed`, kiểm tra lịch sử web trước khi gửi lại. Khi thử lại sau lỗi mạng, giữ nguyên runId, chế độ và nội dung. HTTP 409 báo trùng runId khác nội dung, 422 báo đã chặn, 429 yêu cầu thử lại sau.
3. Lịch chỉ gửi khi `D:\AutoFeed\upload.json` có `"autoApply":true`. Đặt thành `false` để dừng gửi. Không nhập tay lần nữa khi đã áp dụng. Luôn bỏ chọn **Thay toàn bộ theo cửa hàng** nếu phải nhập thủ công. Xem [cách xoay token và khôi phục](../../README.md#nhập-tự-động-từ-windows).

Web so sánh file với dữ liệu hiện có. Đặt, Về, Bán, Tồn hoặc số cặp giảm quá 10% toàn hệ thống hay 20% theo cửa hàng sẽ hiện cảnh báo, vẫn ghi các cặp hợp lệ. Cửa hàng vắng hẳn sẽ giữ số cũ và có cảnh báo. Cờ `yearRollover` miễn cảnh báo Bán khi chuyển năm. Thiếu nguồn, mã lạ, file sai hoặc xác thực lỗi vẫn bị chặn. Hạn mức là 4 MB mỗi yêu cầu và 20.000 cặp, đồng bộ giờ máy trong 5 phút.

Đặt một địa chỉ nhận trong khóa `notifyEmail` của `D:\AutoFeed\upload.json` trên máy. Outlook cổ điển phải có tài khoản đăng nhập trong phiên Windows chạy lịch. Mỗi lượt lịch có cảnh báo hoặc lỗi gửi một thư tóm tắt. Lượt bình thường không gửi. Để trống địa chỉ nếu chưa muốn nhận. Trong nhật ký ngày, `notify-skipped` báo thiếu địa chỉ hợp lệ, `notify-failed` báo lỗi Outlook và `notify-sent` cho biết Outlook đã nhận lệnh gửi. Không gửi kèm file hay token.

Để chạy lại thủ công qua Task Scheduler sau khi đã thành công trong ngày, tạo file trống `D:\AutoFeed\out\YYYY-MM-DD.run-once` theo ngày hiện tại rồi chạy tác vụ AutoFeed. Tác vụ tiêu thụ file một lần và vẫn kiểm tra nguồn, cấu hình gửi và khóa chạy chồng.

## Chạy tay

Chạy từ thư mục gốc dự án có Node 22 và các gói đã cài. Chạy tay không kèm `--scheduled` chỉ xuất cục bộ. Dùng thư mục đầu ra riêng có quyền truy cập hạn chế vì bản sao nguồn chứa dữ liệu kinh doanh.

```powershell
node --max-old-space-size=4096 --import tsx scripts/auto-feed/main.ts --dry-run --out D:\AutoFeed\thu
node --max-old-space-size=4096 --import tsx scripts/auto-feed/main.ts
```

Lệnh đầu tạo đủ kết quả thử và giữ nguyên latest. Lệnh sau cập nhật latest khi thành công. Đợi ít nhất 60 giây để kiểm tra kích thước và giờ sửa trước khi sao chép. Chỉ phân tích bản sao. JSZip đọc XML theo luồng, Bán chỉ giải mã ô A/B/C/M/P và chuỗi tham chiếu tương ứng. Không chạy VBA hay làm mới Pivot. ExcelJS ghi tệp và bộ nhập web đọc lại với mã từ bản xuất Quản trị.

## Đọc kết quả

- Mở `out/YYYY-MM-DD/<runId>/report.md` để xem tổng, số dòng và rà **tất cả kho**, kể cả kho trống. Dòng **DỪNG** hoặc mã thoát khác 0 yêu cầu xem lỗi, không dùng kỳ cũ như số hôm nay. Xem nhật ký `out/YYYY-MM-DD.jsonl` và `manifest.json` để tra tệp, SHA-256 bản sao, thời gian, dòng lọc, tổng trước/sau. Tệp ngoài mẫu chỉ được ghi tên và lý do bỏ qua.
- Đặt toàn bộ file hiện hành, Về cộng H cả 1000 và 5000 từ 01/2026 qua các năm, Bán cộng P có dấu kênh 10 và 20 từ đầu năm, Tồn ZF01/ZT01 tính K+L+M. Kho trống được tính. Tên kho có “bảo hành” hoặc “mua lại”, “TTBH”, “BH (Nhận)” hoặc “BH (Trả)” được loại kể cả khác dấu, khoảng trắng, dấu nối và hoa thường. Kiểm tra cả tên viết tắt trên bảng kho.
- Cảnh báo khi Đặt hoặc Về tháng hiện tại cũ hơn 4 ngày (chỉ ghi trong báo cáo, vẫn gửi lên web), Về dương thiếu ngày GR hoặc không thấy từ khóa kho. Bán/Tồn phải sửa hôm nay (UTC+7). Thiếu nhóm/tháng, trùng khác hash, sai cấu trúc, Bán rỗng hoặc chưa có file năm mới đều giữ latest. Khi file đang thay đổi, chạy lại khi ổn định. Mtime không chứng minh Pivot đã làm mới.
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
  "staleDays": 4,
  "retentionDays": 30,
  "webExportMaxDays": 14,
  "maxAnomalies": 0,
  "time": "07:50",
  "cutoff": "10:15",
  "timeoutMinutes": 14
}
```

Chỉ lọc kho theo mô tả từng dòng. Xóa khóa cũ excludedLocations nếu có trong cấu hình. NHẬP duyệt cả NHẬP_NO update.

Ngày dữ liệu là hôm qua theo UTC+7. Tên file Bán `<năm>.xlsm` trong `saleDir`, Year của Pivot và dòng “Bán năm” đều theo năm của ngày dữ liệu. NHẬP cần đủ cả 1000 và 5000 từ 01/2026 đến tháng của ngày dữ liệu. Đây cũng là tháng hiện tại khi cảnh báo thiếu file hoặc file cũ. Các tháng sau được đánh dấu “Ngoài kỳ”.

Ngày 01/01/2027 vẫn dùng `2026.xlsm` và NHẬP đến 12/2026. Từ 02/01/2027 cần `2027.xlsm` và thêm NHẬP 01/2027. Thư mục, nhật ký, `manifest.day`, kiểm tra thời điểm sửa Bán/Tồn và giới hạn ngày Bán, ngày GR vẫn theo ngày chạy.

### Dọn bản cũ

Sau mỗi lượt chạy, kể cả lượt lỗi, chương trình dọn các thư mục lượt chạy trong `D:\AutoFeed\out` quá `retentionDays` ngày (mặc định 30), trong `out-test` quá 7 ngày và nhật ký ngày của cả hai nơi quá 90 ngày. Đặt `"retentionDays": 0` trong `D:\AutoFeed\config.json` để tắt toàn bộ. Tính theo tên ngày UTC+7, giữ cả ngày đúng hạn và hôm nay. Chạy với đường dẫn khác sẽ bỏ qua dọn dẹp.

Giữ lượt xuất, lượt kiểm tra và lượt gửi thành công gần nhất ở mỗi nơi. Giữ các file tổng hợp, cấu hình, mã xác thực và bản sao web. Chỉ dọn thư mục có tên UUID dưới ngày hợp lệ, bỏ qua liên kết, junction và nội dung lạ. Xem sự kiện `retention-deleted` trong nhật ký ngày để biết đường dẫn đã xóa.

Trên máy UTC+7, lịch AutoFeed chạy ở mức Below Normal lúc 07:50, thử lại mỗi 15 phút từ 08:05 đến 10:05 rồi chốt 10:15. Sau lần thành công theo lịch, các lượt lịch còn lại trong ngày tự bỏ qua. Chạy tay không hủy lịch trong ngày. Tác vụ chạy bù khi lỡ, chống chồng bằng IgnoreNew và khóa thư mục out. Chế độ S4U dùng ổ cục bộ khi chưa đăng nhập. Nếu tài khoản không đủ quyền, đăng ký với `-Interactive` chỉ chạy trong phiên đăng nhập.

Để gỡ lịch, mở PowerShell trong thư mục gốc dự án bằng tài khoản đã đăng ký và chạy lệnh sau. Các file đã xuất vẫn được giữ.

```powershell
.\scripts\auto-feed\unregister-task.ps1
```

Để đăng ký lại sau khi đổi giờ hoặc chuyển thư mục, chạy `.\scripts\auto-feed\register-task.ps1`. Có thể thêm `-WhatIf` để xem trước.
