/** Ngày chạy đã quy về UTC+7 (YYYY-MM-DD). Trừ một ngày lịch, độc lập múi giờ máy. */
export const dataDay = (runDay: string) =>
  new Date(Date.parse(runDay) - 86400000).toISOString().slice(0, 10);
