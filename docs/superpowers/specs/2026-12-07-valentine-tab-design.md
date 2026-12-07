# Thêm tab Valentine — thiết kế ngắn

Ngày: 2026-12-07 · Trạng thái: chờ duyệt

## Mục đích
Valentine (14/2/2027) và vía Thần Tài (15/2/2027) sát nhau. Web hiện tại cần xem được cả hai bộ sản phẩm, số liệu tách riêng.

## Đã chốt
- Chung một web, hai tab: **Xuân Thần Tài** và **Valentine**.
- Mỗi mã sản phẩm chỉ thuộc một dịp.

## Cách làm đã cân nhắc
| Cách | Kết luận |
|---|---|
| 2 tab, chung web | **Chọn**: số liệu tách rõ, dùng lại toàn bộ chức năng |
| 1 tab trộn, lọc theo dịp | Loại: tổng đặt/về bị cộng chung |
| 2 web riêng | Loại: nhập liệu, deploy, sửa lỗi hai nơi |

## Hành vi (đề xuất, sửa được)
**Trang xem**
- Hai tab lớn là một hàng riêng, ngay dưới banner và trên thanh chọn cửa hàng; cuộn xuống thì trôi theo trang, không dính. Mặc định mở Xuân Thần Tài; link cũ vẫn chạy.
- Tab Valentine có link riêng (`?dip=valentine`) để gửi cho cửa hàng.
- Mọi thứ trong tab chỉ tính sản phẩm của dịp đó: lưới/bảng, số đếm trong bộ lọc, số tổng, popup chuyển sản phẩm trước/sau, xuất Excel.
- Đổi tab: giữ cửa hàng/khu vực, kiểu xem và chế độ "Chỉ xem hình"; bỏ bộ lọc nhóm và ô tìm mã.
- Banner đổi theo tab. Valentine dùng **ảnh tĩnh**, không hiệu ứng động (hiệu ứng mây, bụi vàng, cánh mai chỉ thuộc banner Tết); ảnh là `docs/brand/banner_valentine_2048x768.png` (nén WebP khi đưa vào web). Ảnh đã có sẵn chữ nên web không đặt thêm chữ nào lên, chỉ giữ viền lượn vàng ở đáy; vẫn cần tiêu đề ẩn cho trình đọc màn hình. Banner này luôn giữ đúng tỉ lệ 8:3 ở điện thoại và máy tính bảng để chữ không bị cắt. Màu phần còn lại giữ nguyên.

**Trang phân tích**
- Có cùng công tắc dịp, không cộng gộp hai dịp.

**Quản trị**
- Form sản phẩm có ô "Dịp"; danh sách sản phẩm hiển thị và lọc được theo dịp.
- File Excel thêm cột "Dịp" (Thần Tài / Valentine), không bắt buộc. Để trống = giữ nguyên; sản phẩm mới = Thần Tài. File cũ vẫn nhập được.

## Dữ liệu
Thêm trường "dịp" cho sản phẩm, hai giá trị cố định. Toàn bộ sản phẩm hiện có là Thần Tài. Không đổi cách lưu số lượng.

## Không làm
- Màn hình tự tạo thêm dịp mới.
- Một mã thuộc hai dịp, hoặc tách số đặt theo dịp.
- Đổi toàn bộ màu giao diện cho Valentine.

## Để người code quyết
Tên trường, cách truyền tham số, cấu trúc component; theo quy ước sẵn có trong repo.
