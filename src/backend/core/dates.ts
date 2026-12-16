/**
 * Timezone-aware date helpers.
 *
 * Jira returns worklogs as ISO 8601 with an offset (`2026-12-03T09:30:00.000+0900`).
 * Closebook lets each project pick the timezone its billing period is cut in, so
 * "December" means December *at the studio*, not December in UTC. Everything here
 * is pure arithmetics on top of `Intl`, with no external date library, so the
 * behaviour is identical in the Forge runtime and in tests.
 */

import type { IsoDate, IsoDateTime, Period } from '../../shared/types';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export class DateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DateError';
  }
}

/** True when `value` is a real `YYYY-MM-DD` calendar date. */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') {
    return false;
  }
  const match = ISO_DATE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export function assertIsoDate(value: unknown, field: string): IsoDate {
  if (!isIsoDate(value)) {
    throw new DateError(`${field} must be a calendar date in YYYY-MM-DD format (received: ${String(value)})`);
  }
  return value;
}

/** True when the string is an IANA timezone the runtime can format in. */
export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || timeZone.trim() === '') {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Wall-clock parts of an instant in `timeZone`. */
export function zonedParts(instantMs: number, timeZone: string): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(new Date(instantMs));
  const bag: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      bag[part.type] = Number(part.value);
    }
  }
  return {
    year: bag.year,
    month: bag.month,
    day: bag.day,
    hour: bag.hour ?? 0,
    minute: bag.minute ?? 0,
    second: bag.second ?? 0,
  };
}

/** Offset of `timeZone` from UTC at `instantMs`, in milliseconds (east positive). */
export function timeZoneOffsetMs(instantMs: number, timeZone: string): number {
  const p = zonedParts(instantMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - instantMs;
}

function splitDate(date: IsoDate): [number, number, number] {
  const match = ISO_DATE.exec(date);
  if (!match) {
    throw new DateError(`invalid date: ${date}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** First instant (inclusive) of `date` in `timeZone`. */
export function startOfDayInstant(date: IsoDate, timeZone: string): number {
  const [year, month, day] = splitDate(date);
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
  // Two passes settle the offset for zones whose offset changes at midnight.
  const firstOffset = timeZoneOffsetMs(guess, timeZone);
  const candidate = guess - firstOffset;
  const settledOffset = timeZoneOffsetMs(candidate, timeZone);
  return guess - settledOffset;
}

/** First instant (exclusive) of the day after `date` in `timeZone`. */
export function endOfDayInstantExclusive(date: IsoDate, timeZone: string): number {
  return startOfDayInstant(addDays(date, 1), timeZone);
}

/** `YYYY-MM-DD` of an instant as seen from `timeZone`. */
export function dateInTimeZone(isoTimestamp: IsoDateTime, timeZone: string): IsoDate {
  const p = zonedParts(toEpochMs(isoTimestamp), timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Parse a Jira timestamp to epoch milliseconds.
 *
 * Jira uses `+0900` (no colon), which `Date.parse` accepts in V8 but not in every
 * engine, so the offset is normalised first.
 */
export function toEpochMs(isoTimestamp: IsoDateTime): number {
  const normalized = String(isoTimestamp).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) {
    throw new DateError(`invalid timestamp: ${isoTimestamp}`);
  }
  return ms;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const [year, month, day] = splitDate(date);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0',
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function diffDays(from: IsoDate, to: IsoDate): number {
  const [fy, fm, fd] = splitDate(from);
  const [ty, tm, td] = splitDate(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / MS_PER_DAY);
}

/** Inclusive list of dates from `from` to `to`. */
export function eachDate(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  const span = diffDays(from, to);
  for (let i = 0; i <= span; i += 1) {
    out.push(addDays(from, i));
  }
  return out;
}

/** `YYYY-MM` of a date. */
export function monthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

/** First and last day of the month containing `date`. */
export function monthBounds(date: IsoDate): Period {
  const [year, month] = splitDate(date);
  const first = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: first, to: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` };
}

/** The month before the one containing `date`. */
export function previousMonthBounds(date: IsoDate): Period {
  const bounds = monthBounds(date);
  const [year, month] = splitDate(bounds.from);
  const endOfPrevious = new Date(Date.UTC(year, month - 1, 0));
  const prevYear = endOfPrevious.getUTCFullYear();
  const prevMonth = endOfPrevious.getUTCMonth() + 1;
  return monthBounds(`${String(prevYear).padStart(4, '0')}-${String(prevMonth).padStart(2, '0')}-01`);
}

/** Today in `timeZone`. */
export function todayIn(timeZone: string, nowMs: number = Date.now()): IsoDate {
  const p = zonedParts(nowMs, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Validate and normalise a period coming from an MCP tool or the UI. */
export function normalizePeriod(period: Period): Period {
  const from = assertIsoDate(period.from, 'fromDate');
  const to = assertIsoDate(period.to, 'toDate');
  if (diffDays(from, to) < 0) {
    throw new DateError(`fromDate (${from}) must not be after toDate (${to})`);
  }
  return { from, to };
}

/** Human label used in drafts and tool output: `2026-12-01 → 2026-12-31`. */
export function formatPeriod(period: Period): string {
  return `${period.from} → ${period.to}`;
}

/** `December 2026` style label for the period's start month. */
export function periodMonthLabel(period: Period): string {
  const [year, month] = splitDate(period.from);
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

/** True when `date` falls inside `period` (inclusive). */
export function isWithin(period: Period, date: IsoDate): boolean {
  return diffDays(period.from, date) >= 0 && diffDays(date, period.to) >= 0;
}

/** Days elapsed in the period as of `asOf`, clamped to [0, periodDays]. */
export function clampedElapsedDays(period: Period, asOf: IsoDate): number {
  const span = diffDays(period.from, period.to) + 1;
  if (diffDays(period.from, asOf) < 0) {
    return 0;
  }
  const elapsed = diffDays(period.from, asOf) + 1;
  return Math.min(elapsed, span);
}
