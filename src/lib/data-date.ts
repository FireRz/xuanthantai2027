import { dataDay } from "./data-day";
import { formatDateTime } from "./format";

export function dataDate(
  run: { day: string; createdAt: Date } | null,
  lastQuantity: Date | null,
  now: Date,
) {
  const [clock, today] = formatDateTime(now).split(" ");
  // Nhập Excel và sửa số lượng không có ngày chốt. Không gán ngày của lượt tự động cũ.
  const automatic = run && (!lastQuantity || lastQuantity <= run.createdAt);
  const [time, updatedDate] = formatDateTime(automatic ? run.createdAt : lastQuantity).split(" ");
  const date = automatic ? dataDay(run.day).split("-").reverse().join("/") : undefined;
  const late = clock >= "10:30" && run?.day !== today.split("/").reverse().join("-");
  return { date, time, updatedDate: updatedDate?.slice(0, 5), late };
}
