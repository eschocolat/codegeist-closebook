import { describe, expect, it } from 'vitest';
import {
  addDays,
  clampedElapsedDays,
  dateInTimeZone,
  diffDays,
  eachDate,
  endOfDayInstantExclusive,
  isIsoDate,
  isValidTimeZone,
  monthBounds,
  normalizePeriod,
  periodMonthLabel,
  previousMonthBounds,
  startOfDayInstant,
  toEpochMs,
  todayIn,
} from '../src/backend/core/dates';

const HOUR = 3600 * 1000;

describe('isIsoDate', () => {
  it('accepts real calendar dates', () => {
    expect(isIsoDate('2026-12-01')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
  });

  it('rejects impossible or malformed dates', () => {
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('26-01-01')).toBe(false);
    expect(isIsoDate('')).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
    expect(isIsoDate(20261201)).toBe(false);
  });
});

describe('month boundaries', () => {
  it('returns the first and last day of a month', () => {
    expect(monthBounds('2026-12-17')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('handles February in a leap year', () => {
    expect(monthBounds('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthBounds('2027-02-10')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });

  it('crosses the year boundary for the previous month', () => {
    expect(previousMonthBounds('2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });

  it('labels a period by its start month', () => {
    expect(periodMonthLabel({ from: '2026-12-01', to: '2026-12-31' })).toBe('December 2026');
  });
});

describe('day arithmetic', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('counts days between dates', () => {
    expect(diffDays('2026-12-01', '2026-12-31')).toBe(30);
    expect(diffDays('2026-12-31', '2026-12-01')).toBe(-30);
    expect(diffDays('2026-12-01', '2026-12-01')).toBe(0);
  });

  it('enumerates an inclusive range', () => {
    expect(eachDate('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('clamps elapsed days to the period', () => {
    const period = { from: '2026-12-01', to: '2026-12-31' };
    expect(clampedElapsedDays(period, '2026-11-20')).toBe(0);
    expect(clampedElapsedDays(period, '2026-12-17')).toBe(17);
    expect(clampedElapsedDays(period, '2026-12-31')).toBe(31);
    expect(clampedElapsedDays(period, '2027-01-15')).toBe(31);
  });

  it('formats today in a timezone', () => {
    // 2026-12-16T22:30Z is already 2026-12-17 in Seoul.
    const instant = Date.UTC(2026, 11, 16, 22, 30);
    expect(todayIn('Asia/Seoul', instant)).toBe('2026-12-17');
    expect(todayIn('UTC', instant)).toBe('2026-12-16');
    expect(todayIn('America/New_York', instant)).toBe('2026-12-16');
  });
});

describe('timezone handling', () => {
  it('validates IANA timezones', () => {
    expect(isValidTimeZone('Asia/Seoul')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone(undefined)).toBe(false);
  });

  it('resolves the start of a day in a fixed-offset timezone', () => {
    const start = startOfDayInstant('2026-12-01', 'Asia/Seoul');
    expect(start).toBe(Date.UTC(2026, 11, 1) - 9 * HOUR);
    expect(endOfDayInstantExclusive('2026-12-01', 'Asia/Seoul')).toBe(Date.UTC(2026, 11, 2) - 9 * HOUR);
  });

  it('resolves a day that is 23 hours long because of DST', () => {
    // US DST starts on 2026-03-08.
    const start = startOfDayInstant('2026-03-08', 'America/New_York');
    const end = endOfDayInstantExclusive('2026-03-08', 'America/New_York');
    expect((end - start) / HOUR).toBe(23);
  });

  it('resolves a day that is 25 hours long because of DST', () => {
    // US DST ends on 2026-11-01.
    const start = startOfDayInstant('2026-11-01', 'America/New_York');
    const end = endOfDayInstantExclusive('2026-11-01', 'America/New_York');
    expect((end - start) / HOUR).toBe(25);
  });

  it('parses Jira offsets written without a colon', () => {
    expect(toEpochMs('2026-12-01T00:30:00.000+0900')).toBe(Date.UTC(2026, 11, 1, 0, 30) - 9 * HOUR);
    expect(toEpochMs('2026-12-01T00:30:00.000+09:00')).toBe(Date.UTC(2026, 11, 1, 0, 30) - 9 * HOUR);
    expect(toEpochMs('2026-12-01T00:30:00.000Z')).toBe(Date.UTC(2026, 11, 1, 0, 30));
  });

  it('buckets an instant into the right local date', () => {
    expect(dateInTimeZone('2026-11-30T15:30:00.000+0000', 'Asia/Seoul')).toBe('2026-12-01');
    expect(dateInTimeZone('2026-11-30T15:30:00.000+0000', 'UTC')).toBe('2026-11-30');
    expect(dateInTimeZone('2026-12-01T00:30:00.000+0900', 'UTC')).toBe('2026-11-30');
  });

  it('throws on unparseable timestamps', () => {
    expect(() => toEpochMs('not a date')).toThrow(/invalid timestamp/);
  });
});

describe('period validation', () => {
  it('normalises a valid period', () => {
    expect(normalizePeriod({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('rejects a reversed or malformed period', () => {
    expect(() => normalizePeriod({ from: '2026-12-31', to: '2026-12-01' })).toThrow(/must not be after/);
    expect(() => normalizePeriod({ from: '2026-12-31', to: '2026-12-01' })).toThrow(/must not be after/);
    expect(() => normalizePeriod({ from: '12/01/2026', to: '2026-12-31' })).toThrow(/fromDate/);
  });
});
