import { ConvexError } from "convex/values";

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_LOAN_DAYS = 30;

/** Today's date in UTC as YYYY-MM-DD. */
export function todayUtc(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function assertDate(value: string): void {
  const parsed = new Date(`${value}T00:00:00Z`);
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
  if (!valid) throw new ConvexError("Use a real date, like 2027-01-31.");
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

export function assertLoanRange(start: string, end: string, today: string) {
  assertDate(start);
  assertDate(end);
  if (start < today) throw new ConvexError("The start date has passed.");
  if (end < start) {
    throw new ConvexError("The end date is before the start date.");
  }
  if (daysBetween(start, end) + 1 > MAX_LOAN_DAYS) {
    throw new ConvexError(`A loan can last up to ${MAX_LOAN_DAYS} days.`);
  }
}

export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
