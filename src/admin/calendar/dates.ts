import { formatDate } from "@/lib/utils";

export function addDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function startOfWeek(day: string) {
  const dayOfWeek = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((dayOfWeek + 6) % 7));
}

export function shiftMonth(day: string, count: number) {
  const [year, month, date] = day.split("-").map(Number);
  const targetMonth = month - 1 + count;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(date, lastDay))).toISOString().slice(0, 10);
}

const rangeFormat = new Intl.DateTimeFormat("it-IT", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

export function weekLabel(first: string, last: string) {
  return rangeFormat.formatRange(new Date(`${first}T00:00:00Z`), new Date(`${last}T00:00:00Z`));
}

export const weekdays = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
export const fullDay = (day: string) => formatDate(`${day}T12:00:00Z`, { weekday: "long", day: "numeric", month: "long" });
