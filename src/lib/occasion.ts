import { normalizeText } from "./normalize-text";

export const OCCASIONS = ["THAN_TAI", "VALENTINE"] as const;
export type Occasion = (typeof OCCASIONS)[number];

export const OCCASION_TAB_LABELS: Record<Occasion, string> = {
  THAN_TAI: "Xuân Thần Tài",
  VALENTINE: "Valentine",
};

export const OCCASION_TITLES: Record<Occasion, string> = {
  THAN_TAI: "Xuân Thần Tài 2027",
  VALENTINE: "Valentine 2027",
};

export const OCCASION_SHEET_LABELS: Record<Occasion, string> = {
  THAN_TAI: "Thần Tài",
  VALENTINE: "Valentine",
};

export function parseOccasionCell(raw: string): Occasion | null {
  const value = normalizeText(raw);
  if (value === "thần tài" || value === "xuân thần tài") return "THAN_TAI";
  return value === "valentine" ? "VALENTINE" : null;
}
