/** Presentation helpers that only the panel needs. */

import type { BillingSummary, DailySummary } from '../shared/types';

export interface WeeklyBucket {
  week: string;
  hours: number;
  kind: 'Billable' | 'Internal' | 'Needs review';
}

/**
 * Group daily hours into 1–5 buckets for the chart, so a 31-day month reads as a
 * pattern instead of 93 unreadable bars.
 */
export function weeklyBuckets(daily: DailySummary[]): WeeklyBucket[] {
  const buckets = new Map<number, { billable: number; internal: number; unclassified: number }>();

  for (const day of daily) {
    const dayOfMonth = Number(day.date.slice(8, 10));
    const week = Math.min(5, Math.max(1, Math.ceil(dayOfMonth / 7)));
    const bucket = buckets.get(week) ?? { billable: 0, internal: 0, unclassified: 0 };
    bucket.billable += day.billableHours;
    bucket.internal += day.internalHours;
    bucket.unclassified += day.unclassifiedHours;
    buckets.set(week, bucket);
  }

  const rows: WeeklyBucket[] = [];
  for (const [week, bucket] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    rows.push({ week: `Week ${week}`, hours: round(bucket.billable), kind: 'Billable' });
    if (bucket.internal > 0) {
      rows.push({ week: `Week ${week}`, hours: round(bucket.internal), kind: 'Internal' });
    }
    if (bucket.unclassified > 0) {
      rows.push({ week: `Week ${week}`, hours: round(bucket.unclassified), kind: 'Needs review' });
    }
  }
  return rows;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export type Tone = 'good' | 'warning' | 'critical' | 'neutral';

/** One place that decides how a number should look, used by every card. */
export function budgetTone(summary: BillingSummary): Tone {
  switch (summary.budget.status) {
    case 'over':
      return 'critical';
    case 'at-risk':
      return 'warning';
    case 'ok':
      return 'good';
    default:
      return 'neutral';
  }
}

export function unbilledTone(summary: BillingSummary): Tone {
  if (summary.unbilled.length === 0) {
    return 'good';
  }
  return summary.unbilled.some((issue) => issue.source === 'rule') ? 'warning' : 'neutral';
}

export function classificationHint(summary: BillingSummary): string {
  const { rule, heuristic, none } = summary.classificationSources;
  return `${rule} by rule · ${heuristic} by heuristic · ${none} needs review`;
}

/** A safe percentage for ProgressBar (0–1). */
export function progressValue(pct: number | null): number {
  if (pct === null || Number.isNaN(pct)) {
    return 0;
  }
  return Math.max(0, Math.min(1, pct / 100));
}
