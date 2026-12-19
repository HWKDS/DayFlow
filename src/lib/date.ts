import { DEFAULT_TIMEZONE } from "@/lib/constants";

/**
 * Returns YYYY-MM-DD for a given Date instant in the user's configured IANA timezone.
 */
export function getLocalDateKey(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE
): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Shift a YYYY-MM-DD date key by N calendar days using UTC calendar math (DST-safe).
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Day of week (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD date key.
 */
export function getDayOfWeek(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Difference in whole calendar days: dateA - dateB.
 */
export function diffDateKeys(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split("-").map(Number);
  const [yb, mb, db] = dateB.split("-").map(Number);
  const msA = Date.UTC(ya, ma - 1, da);
  const msB = Date.UTC(yb, mb - 1, db);
  return Math.round((msA - msB) / (1000 * 60 * 60 * 24));
}

export function formatReadableDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(dt);
}

export function formatShortDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(dt);
}

export function getMonthDateRange(year: number, month1To12: number): {
  startDate: string;
  endDate: string;
  daysInMonth: number;
} {
  const startDate = `${year}-${String(month1To12).padStart(2, "0")}-01`;
  const daysInMonth = new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
  const endDate = `${year}-${String(month1To12).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
  return { startDate, endDate, daysInMonth };
}
