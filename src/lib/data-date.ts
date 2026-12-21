import { formatDateTime } from "./format";

export function dataDate(
  run: { day: string; createdAt: Date } | null,
  fallback: Date | null,
  now: Date,
) {
  const [clock, today] = formatDateTime(now).split(" ");
  const at = run?.createdAt ?? fallback;
  const [time, lastDate] = formatDateTime(at).split(" ");
  const day = run?.day.split("-").reverse().join("/");
  return { date: day ?? lastDate, time, late: clock >= "10:30" && day !== today };
}
