import { viewerSettings } from "@/server/services/viewer-sales";
import { ViewerSwitch } from "./sales-switch";
export default async function AdminHomePage() {
  const { defaults, showSales } = await viewerSettings();
  return (
    <div>
      <h1 className="text-xl font-semibold">Tổng quan</h1>
      <ViewerSwitch
        setting="sales"
        title="Hiện số liệu bán cho người xem"
        enabled={showSales}
        confirmation={
          showSales
            ? "Ẩn Bán và % Bán với người xem? Tồn vẫn hiển thị."
            : "Hiện lại Bán và % Bán với người xem?"
        }
      >
        Khi tắt, danh mục, trang Phân tích và Excel của người xem sẽ ẩn Bán và % Bán. Tồn vẫn hiện.
        Quản trị viên vẫn xem đủ số liệu khi đăng nhập.
      </ViewerSwitch>
      <ViewerSwitch
        setting="photo"
        title="Chế độ xem mặc định"
        enabled={defaults.photo}
        labels={["Có số liệu", "Chỉ xem hình"]}
        confirmation={
          defaults.photo
            ? "Mặc định hiển thị số liệu khi mở danh mục?"
            : "Mặc định chỉ xem hình khi mở danh mục?"
        }
      >
        Chọn có hiển thị số lượng khi mở danh mục. Người xem có thể đổi bằng công tắc Chỉ xem hình.
      </ViewerSwitch>
      <ViewerSwitch
        setting="view"
        title="Dạng xem mặc định"
        enabled={defaults.view === "list"}
        labels={["Thẻ", "Bảng"]}
        confirmation={
          defaults.view === "list"
            ? "Mở danh mục ở dạng thẻ theo mặc định?"
            : "Mở danh mục ở dạng bảng theo mặc định?"
        }
      >
        Hiển thị sản phẩm dưới dạng thẻ hoặc bảng khi đường dẫn chưa chọn dạng xem.
      </ViewerSwitch>
      <ViewerSwitch
        setting="all"
        title="Xem tất cả SP mặc định"
        enabled={defaults.all}
        confirmation={
          defaults.all
            ? "Mặc định chỉ hiện sản phẩm có số liệu trong phạm vi đã chọn?"
            : "Mặc định hiện tất cả sản phẩm khi chọn cửa hàng hoặc khu vực?"
        }
      >
        Khi tắt, cửa hàng hoặc khu vực chỉ hiện sản phẩm có BPH, đã về, còn tồn
        {showSales && " hoặc đã bán"}. Khi bật, mọi sản phẩm đều hiện.
      </ViewerSwitch>
    </div>
  );
}
