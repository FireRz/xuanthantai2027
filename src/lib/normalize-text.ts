/** Chuẩn hóa khoảng trắng, hoa/thường và Unicode để so khớp chữ tiếng Việt. */
export function normalizeText(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}
