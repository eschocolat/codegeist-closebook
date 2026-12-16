/**
 * Aggregation: turn Jira issues + worklogs into one billing summary.
 *
 * This module is pure. It receives data that has already been fetched from Jira,
 * which keeps the interesting logic (period math, classification, budget burn,
 * margin, unbilled detection) out of the platform and fully unit tested.
 *
 * Rounding policy: seconds are summed first and converted to hours at the end, so
 * a hundred 1-minute worklogs do not drift. Money and percentages are rounded for
 * display only (2 decimals / 1 decimal).
 */

import type {
  Alert,
  AssigneeSummary,
  BillingRules,
  BillingSummary,
  BudgetStatus,
  Classification,
  DailySummary,
  IssueMeta,
  IssueSummary,
  Period,
  UnbilledIssue,
  Worklog,
} from '../../shared/types';
import { classifyIssue } from './classify';
import {
  clampedElapsedDays,
  dateInTimeZone,
  diffDays,
  eachDate,
  endOfDayInstantExclusive,
  normalizePeriod,
  startOfDayInstant,
  toEpochMs,
} from './dates';

/** Threshold at which a healthy budget starts to look uncomfortable. */
export const BUDGET_WARNING_PCT = 85;

export interface BuildSummaryInput {
  projectKey: string;
  period: Period;
  timezone: string;
  asOf: string;
  rules: BillingRules;
  issues: IssueMeta[];
  worklogs: Worklog[];
  billedIssueKeys?: string[];
}

export function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function secondsToHours(seconds: number): number {
  return round(seconds / 3600, 2);
}

const UNASSIGNED = 'Unassigned';

interface IssueBucket {
  key: string;
  seconds: number;
  billableSeconds: number;
  internalSeconds: number;
  unclassifiedSeconds: number;
  worklogCount: number;
  lastStartedMs: number;
}

function emptyBucket(key: string): IssueBucket {
  return {
    key,
    seconds: 0,
    billableSeconds: 0,
    internalSeconds: 0,
    unclassifiedSeconds: 0,
    worklogCount: 0,
    lastStartedMs: 0,
  };
}

function bucketField(classification: Classification): keyof Pick<
  IssueBucket,
  'billableSeconds' | 'internalSeconds' | 'unclassifiedSeconds'
> {
  switch (classification) {
    case 'billable':
      return 'billableSeconds';
    case 'internal':
      return 'internalSeconds';
    default:
      return 'unclassifiedSeconds';
  }
}

function computeBudget(input: {
  rules: BillingRules;
  loggedHours: number;
  billableHours: number;
  billableAmount: number | null;
  period: Period;
  asOf: string;
}): BudgetStatus {
  const { rules, loggedHours, billableHours, billableAmount, period, asOf } = input;
  const budgetHours = rules.budgetHours;
  const budgetAmount = rules.budgetAmount;

  const billableBurnPct = budgetHours && budgetHours > 0 ? round((billableHours / budgetHours) * 100, 1) : null;
  const totalBurnPct = budgetHours && budgetHours > 0 ? round((loggedHours / budgetHours) * 100, 1) : null;
  const remainingHours = budgetHours === null ? null : round(budgetHours - billableHours, 2);
  const amountBurnPct =
    budgetAmount && budgetAmount > 0 && billableAmount !== null ? round((billableAmount / budgetAmount) * 100, 1) : null;

  let projectedHours: number | null = null;
  let projectedBurnPct: number | null = null;
  if (budgetHours !== null && budgetHours > 0 && diffDays(asOf, period.to) > 0) {
    const elapsed = clampedElapsedDays(period, asOf);
    const periodDays = diffDays(period.from, period.to) + 1;
    if (elapsed > 0) {
      projectedHours = round((billableHours / elapsed) * periodDays, 2);
      projectedBurnPct = round((projectedHours / budgetHours) * 100, 1);
    }
  }

  let status: BudgetStatus['status'] = 'unknown';
  if (budgetHours !== null || budgetAmount !== null) {
    const over =
      (billableBurnPct !== null && billableBurnPct > 100) || (amountBurnPct !== null && amountBurnPct > 100);
    const atRisk =
      (projectedBurnPct !== null && projectedBurnPct > 100) ||
      (billableBurnPct !== null && billableBurnPct >= BUDGET_WARNING_PCT) ||
      (amountBurnPct !== null && amountBurnPct >= BUDGET_WARNING_PCT);
    status = over ? 'over' : atRisk ? 'at-risk' : 'ok';
  }

  return {
    budgetHours,
    billableBurnPct,
    totalBurnPct,
    remainingHours,
    projectedHours,
    projectedBurnPct,
    budgetAmount,
    amountBurnPct,
    status,
  };
}

/**
 * Build the full summary for one project and one period.
 */
export function buildSummary(input: BuildSummaryInput): BillingSummary {
  const period = normalizePeriod(input.period);
  const timezone = input.timezone;
  const rules = input.rules;
  const periodStart = startOfDayInstant(period.from, timezone);
  const periodEnd = endOfDayInstantExclusive(period.to, timezone);

  const issuesByKey = new Map<string, IssueMeta>();
  for (const issue of input.issues) {
    issuesByKey.set(issue.key, issue);
  }

  const buckets = new Map<string, IssueBucket>();
  const assigneeSeconds = new Map<string, { name: string; seconds: number; billable: number; internal: number; unclassified: number; issues: Set<string> }>();
  const dailySeconds = new Map<string, { billable: number; internal: number; unclassified: number }>();
  for (const date of eachDate(period.from, period.to)) {
    dailySeconds.set(date, { billable: 0, internal: 0, unclassified: 0 });
  }

  let worklogCount = 0;
  let billableSeconds = 0;
  let internalSeconds = 0;
  let unclassifiedSeconds = 0;

  for (const worklog of input.worklogs) {
    const startedMs = toEpochMs(worklog.started);
    if (startedMs < periodStart || startedMs >= periodEnd) {
      continue;
    }
    const seconds = Math.max(0, Math.round(worklog.seconds));
    if (seconds === 0) {
      continue;
    }

    const issue = issuesByKey.get(worklog.issueKey);
    const result = classifyIssue(
      {
        labels: issue?.labels ?? [],
        components: issue?.components ?? [],
        issueType: issue?.issueType ?? '',
      },
      rules,
    );

    const bucket = buckets.get(worklog.issueKey) ?? emptyBucket(worklog.issueKey);
    bucket.seconds += seconds;
    bucket[bucketField(result.classification)] += seconds;
    bucket.worklogCount += 1;
    bucket.lastStartedMs = Math.max(bucket.lastStartedMs, startedMs);
    buckets.set(worklog.issueKey, bucket);

    worklogCount += 1;
    if (result.classification === 'billable') {
      billableSeconds += seconds;
    } else if (result.classification === 'internal') {
      internalSeconds += seconds;
    } else {
      unclassifiedSeconds += seconds;
    }

    const authorKey = worklog.authorAccountId || 'unknown';
    const author = assigneeSeconds.get(authorKey) ?? {
      name: worklog.authorName || UNASSIGNED,
      seconds: 0,
      billable: 0,
      internal: 0,
      unclassified: 0,
      issues: new Set<string>(),
    };
    if (worklog.authorName) {
      author.name = worklog.authorName;
    }
    author.seconds += seconds;
    author[result.classification] += seconds;
    author.issues.add(worklog.issueKey);
    assigneeSeconds.set(authorKey, author);

    const dayKey = dateInTimeZone(worklog.started, timezone);
    const day = dailySeconds.get(dayKey) ?? { billable: 0, internal: 0, unclassified: 0 };
    day[result.classification] += seconds;
    dailySeconds.set(dayKey, day);
  }

  const billed = new Set((input.billedIssueKeys ?? []).map((key) => key.toUpperCase()));
  const hourlyRate = rules.hourlyRate;
  const costRate = rules.costRate;

  const issues: IssueSummary[] = [];
  const unbilled: UnbilledIssue[] = [];
  const classificationSources = { rule: 0, heuristic: 0, none: 0 };

  for (const bucket of buckets.values()) {
    const meta = issuesByKey.get(bucket.key);
    const result = classifyIssue(
      { labels: meta?.labels ?? [], components: meta?.components ?? [], issueType: meta?.issueType ?? '' },
      rules,
    );
    classificationSources[result.source === 'heuristic' ? 'heuristic' : result.source === 'rule' ? 'rule' : 'none'] += 1;

    const billableHours = secondsToHours(bucket.billableSeconds);
    const revenue = hourlyRate === null ? null : round(billableHours * hourlyRate, 2);
    const isBilled = billed.has(bucket.key.toUpperCase());

    issues.push({
      key: bucket.key,
      summary: meta?.summary ?? '(issue not searchable by this user)',
      issueType: meta?.issueType ?? 'Unknown',
      status: meta?.status ?? 'Unknown',
      labels: meta?.labels ?? [],
      components: meta?.components ?? [],
      assigneeAccountId: meta?.assigneeAccountId ?? null,
      assigneeName: meta?.assigneeName ?? null,
      hours: secondsToHours(bucket.seconds),
      billableHours,
      internalHours: secondsToHours(bucket.internalSeconds),
      classification: result.classification,
      matchedBy: result.matchedBy,
      match: result.match,
      source: result.source,
      revenue,
      estimateHours: meta?.originalEstimateSeconds ? secondsToHours(meta.originalEstimateSeconds) : null,
      billed: isBilled,
      worklogCount: bucket.worklogCount,
    });

    if (result.classification === 'billable' && billableHours > 0 && !isBilled) {
      unbilled.push({
        key: bucket.key,
        summary: meta?.summary ?? '(issue not searchable by this user)',
        assigneeName: meta?.assigneeName ?? null,
        billableHours,
        revenue,
        classification: result.classification,
        matchedBy: result.matchedBy,
        match: result.match,
        source: result.source,
        lastWorked: dateInTimeZone(new Date(bucket.lastStartedMs).toISOString(), timezone),
      });
    }
  }

  issues.sort((a, b) => b.hours - a.hours || a.key.localeCompare(b.key));
  unbilled.sort((a, b) => b.billableHours - a.billableHours || a.key.localeCompare(b.key));

  const assignees: AssigneeSummary[] = [...assigneeSeconds.entries()].map(([accountId, agg]) => {
    const billableHours = secondsToHours(agg.billable);
    return {
      accountId,
      name: agg.name,
      hours: secondsToHours(agg.seconds),
      billableHours,
      internalHours: secondsToHours(agg.internal),
      unclassifiedHours: secondsToHours(agg.unclassified),
      revenue: hourlyRate === null ? null : round(billableHours * hourlyRate, 2),
      issueCount: agg.issues.size,
    };
  });
  assignees.sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));

  const daily: DailySummary[] = [...dailySeconds.entries()]
    .map(([date, agg]) => ({
      date,
      billableHours: secondsToHours(agg.billable),
      internalHours: secondsToHours(agg.internal),
      unclassifiedHours: secondsToHours(agg.unclassified),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const loggedHours = secondsToHours(billableSeconds + internalSeconds + unclassifiedSeconds);
  const billableHours = secondsToHours(billableSeconds);
  const billableAmount = hourlyRate === null ? null : round(billableHours * hourlyRate, 2);
  const cost = costRate === null ? null : round(loggedHours * costRate, 2);
  const margin = cost === null || billableAmount === null ? null : round(billableAmount - cost, 2);
  const marginPct = margin === null || !billableAmount ? null : round((margin / billableAmount) * 100, 1);
  const unbilledAmount =
    hourlyRate === null ? null : round(unbilled.reduce((sum, item) => sum + item.billableHours, 0) * hourlyRate, 2);

  const budget = computeBudget({
    rules,
    loggedHours,
    billableHours,
    billableAmount,
    period,
    asOf: input.asOf,
  });

  const alerts = buildAlerts({
    rules,
    totals: {
      loggedHours,
      billableHours,
      unclassifiedHours: secondsToHours(unclassifiedSeconds),
      worklogCount,
    },
    unbilled,
    budget,
    classificationSources,
  });

  return {
    projectKey: input.projectKey,
    period,
    timezone,
    currency: rules.currency,
    asOf: input.asOf,
    periodDays: diffDays(period.from, period.to) + 1,
    elapsedDays: clampedElapsedDays(period, input.asOf),
    totals: {
      loggedHours,
      billableHours,
      internalHours: secondsToHours(internalSeconds),
      unclassifiedHours: secondsToHours(unclassifiedSeconds),
      billableShare: loggedHours > 0 ? round(billableHours / loggedHours, 3) : 0,
      issueCount: issues.length,
      contributorCount: assignees.length,
      worklogCount,
    },
    revenue: {
      hourlyRate,
      billableAmount,
      cost,
      margin,
      marginPct,
      unbilledAmount,
    },
    budget,
    assignees,
    daily,
    issues,
    unbilled,
    alerts,
    classificationSources,
  };
}

function buildAlerts(input: {
  rules: BillingRules;
  totals: { loggedHours: number; billableHours: number; unclassifiedHours: number; worklogCount: number };
  unbilled: UnbilledIssue[];
  budget: BudgetStatus;
  classificationSources: { rule: number; heuristic: number; none: number };
}): Alert[] {
  const alerts: Alert[] = [];
  const { totals, unbilled, budget, classificationSources, rules } = input;

  if (totals.worklogCount === 0) {
    alerts.push({
      code: 'no-worklogs',
      level: 'info',
      message: 'No worklogs were logged in this period.',
    });
    return alerts;
  }

  if (totals.unclassifiedHours > 0) {
    const count = classificationSources.none;
    alerts.push({
      code: 'unclassified-work',
      level: 'warning',
      message: `${totals.unclassifiedHours} h on ${count} issue${count === 1 ? '' : 's'} could not be classified. Add a billable or internal label/component rule so this work is not lost at invoicing.`,
    });
  }

  if (classificationSources.heuristic > 0) {
    alerts.push({
      code: 'heuristic-classification',
      level: 'info',
      message: `${classificationSources.heuristic} issue${classificationSources.heuristic === 1 ? '' : 's'} were classified by heuristic labels, not by your rules. Review the rules to make billing exact.`,
    });
  }

  if (unbilled.length > 0) {
    const hours = round(
      unbilled.reduce((sum, item) => sum + item.billableHours, 0),
      2,
    );
    alerts.push({
      code: 'unbilled-work',
      level: 'warning',
      message: `${unbilled.length} billable issue${unbilled.length === 1 ? '' : 's'} (${hours} h) ${unbilled.length === 1 ? 'has' : 'have'} not been marked as billed yet.`,
    });
  }

  if (rules.hourlyRate === null && totals.billableHours > 0) {
    alerts.push({
      code: 'missing-rate',
      level: 'info',
      message: 'No hourly rate is configured, so revenue and margin are hidden. Set a rate in the Closebook rules.',
    });
  } else if (rules.costRate === null && rules.hourlyRate !== null) {
    alerts.push({
      code: 'missing-cost-rate',
      level: 'info',
      message: 'No cost rate is configured, so margin cannot be calculated. Add a cost rate in the Closebook rules.',
    });
  }

  if (budget.status === 'over') {
    const parts: string[] = [];
    if (budget.billableBurnPct !== null) {
      parts.push(`${budget.billableBurnPct}% of the ${budget.budgetHours} h budget used`);
    }
    if (budget.amountBurnPct !== null) {
      parts.push(`${budget.amountBurnPct}% of the ${budget.budgetAmount} ${rules.currency} budget used`);
    }
    alerts.push({
      code: 'budget-over',
      level: 'critical',
      message: `Budget exceeded: ${parts.join(', ')}.`,
    });
  } else if (budget.status === 'at-risk') {
    const projection =
      budget.projectedBurnPct !== null ? ` Projected month end is ${budget.projectedBurnPct}% of budget.` : '';
    alerts.push({
      code: 'budget-at-risk',
      level: 'warning',
      message: `Budget is at risk: ${budget.billableBurnPct ?? 0}% of ${budget.budgetHours} h used.${projection}`,
    });
  }

  return alerts;
}
