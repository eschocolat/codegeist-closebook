import { describe, expect, it } from 'vitest';
import { buildSummary, round, secondsToHours, type BuildSummaryInput } from '../src/backend/core/aggregate';
import type { BillingRules, IssueMeta, Worklog } from '../src/shared/types';
import { DECEMBER, makeIssue, makeRules, makeWorklog, PROJECT } from './fixtures';

function standardRules(overrides: Partial<BillingRules> = {}): BillingRules {
  return makeRules({
    timezone: 'Asia/Seoul',
    hourlyRate: 100,
    costRate: 40,
    budgetHours: 20,
    billableLabels: ['billable'],
    internalLabels: ['internal'],
    ...overrides,
  });
}

const ISSUES: IssueMeta[] = [
  makeIssue({ key: 'ACME-1', summary: 'Checkout rework', labels: ['billable'], assigneeName: 'Dana', issueType: 'Story' }),
  makeIssue({ key: 'ACME-2', summary: 'Internal tooling', labels: ['internal'], issueType: 'Task' }),
  makeIssue({ key: 'ACME-3', summary: 'Kickoff workshop', issueType: 'Task' }),
];

const WORKLOGS: Worklog[] = [
  makeWorklog({ issueKey: 'ACME-1', started: '2026-12-02T10:00:00.000+0900', minutes: 360, authorAccountId: 'acc-dana', authorName: 'Dana' }),
  makeWorklog({ issueKey: 'ACME-1', started: '2026-12-03T10:00:00.000+0900', minutes: 210, authorAccountId: 'acc-min', authorName: 'Min' }),
  makeWorklog({ issueKey: 'ACME-2', started: '2026-12-04T10:00:00.000+0900', minutes: 120, authorAccountId: 'acc-dana', authorName: 'Dana' }),
  makeWorklog({ issueKey: 'ACME-3', started: '2026-12-05T10:00:00.000+0900', minutes: 90, authorAccountId: 'acc-min', authorName: 'Min' }),
  // Logged before the period starts: must be ignored.
  makeWorklog({ issueKey: 'ACME-1', started: '2026-11-20T10:00:00.000+0900', minutes: 480 }),
];

function build(overrides: Partial<BuildSummaryInput> = {}) {
  return buildSummary({
    projectKey: PROJECT,
    period: DECEMBER,
    timezone: 'Asia/Seoul',
    asOf: '2026-12-10',
    rules: standardRules(),
    issues: ISSUES,
    worklogs: WORKLOGS,
    ...overrides,
  });
}

describe('rounding helpers', () => {
  it('rounds half away from zero without float noise', () => {
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(9.5 / 3, 2)).toBe(3.17);
  });

  it('converts seconds to hours with two decimals', () => {
    expect(secondsToHours(21600)).toBe(6);
    expect(secondsToHours(100 * 60)).toBe(1.67);
    expect(secondsToHours(0)).toBe(0);
  });
});

describe('totals', () => {
  it('splits logged hours into billable, internal and unclassified', () => {
    const summary = build();
    expect(summary.totals).toMatchObject({
      loggedHours: 13,
      billableHours: 9.5,
      internalHours: 2,
      unclassifiedHours: 1.5,
      issueCount: 3,
      contributorCount: 2,
      worklogCount: 4,
    });
    expect(summary.totals.billableShare).toBe(0.731);
  });

  it('excludes worklogs outside the period', () => {
    const summary = build();
    expect(summary.issues.find((issue) => issue.key === 'ACME-1')?.hours).toBe(9.5);
  });

  it('cuts the period in the project timezone, not in UTC', () => {
    const nearMidnight = [
      makeWorklog({ issueKey: 'ACME-1', started: '2026-12-01T00:30:00.000+0900', minutes: 60 }),
    ];
    const seoul = build({ worklogs: nearMidnight, timezone: 'Asia/Seoul' });
    const utc = build({ worklogs: nearMidnight, timezone: 'UTC', rules: standardRules({ timezone: 'UTC' }) });
    expect(seoul.totals.billableHours).toBe(1);
    expect(utc.totals.loggedHours).toBe(0);
    expect(utc.alerts.map((alert) => alert.code)).toContain('no-worklogs');
  });

  it('keeps a worklog whose issue the user can no longer search, flagged as such', () => {
    const summary = build({
      issues: [],
      worklogs: [makeWorklog({ issueKey: 'ACME-9', started: '2026-12-02T10:00:00.000+0900', minutes: 30 })],
    });
    expect(summary.issues[0]).toMatchObject({ key: 'ACME-9', summary: '(issue not searchable by this user)' });
  });
});

describe('classification rollup', () => {
  it('records how each issue was classified and how many needed review', () => {
    const summary = build();
    const byKey = Object.fromEntries(summary.issues.map((issue) => [issue.key, issue]));
    expect(byKey['ACME-1']).toMatchObject({ classification: 'billable', matchedBy: 'label', match: 'billable', source: 'rule' });
    expect(byKey['ACME-2']).toMatchObject({ classification: 'internal', source: 'rule' });
    expect(byKey['ACME-3']).toMatchObject({ classification: 'unclassified', source: 'none' });
    expect(summary.classificationSources).toEqual({ rule: 2, heuristic: 0, none: 1 });
  });

  it('flags heuristic guesses in the alerts', () => {
    const summary = build({
      rules: standardRules({ billableLabels: [], internalLabels: [] }),
    });
    expect(summary.alerts.map((alert) => alert.code)).toContain('heuristic-classification');
  });
});

describe('money', () => {
  it('calculates billable value, cost and margin from rates', () => {
    const summary = build();
    expect(summary.revenue).toMatchObject({
      hourlyRate: 100,
      billableAmount: 950,
      cost: 520,
      margin: 430,
      marginPct: 45.3,
    });
  });

  it('hides revenue when no rate is configured and says so', () => {
    const summary = build({ rules: standardRules({ hourlyRate: null }) });
    expect(summary.revenue.billableAmount).toBeNull();
    expect(summary.revenue.margin).toBeNull();
    expect(summary.alerts.map((alert) => alert.code)).toContain('missing-rate');
  });

  it('hides margin when only the billing rate is configured', () => {
    const summary = build({ rules: standardRules({ costRate: null }) });
    expect(summary.revenue.billableAmount).toBe(950);
    expect(summary.revenue.margin).toBeNull();
    expect(summary.alerts.map((alert) => alert.code)).toContain('missing-cost-rate');
  });
});

describe('budget', () => {
  it('reports burn, remaining hours and a pace projection', () => {
    const summary = build();
    expect(summary.budget).toMatchObject({
      budgetHours: 20,
      billableBurnPct: 47.5,
      totalBurnPct: 65,
      remainingHours: 10.5,
      projectedHours: 29.45,
      projectedBurnPct: 147.3,
      status: 'at-risk',
    });
    expect(summary.elapsedDays).toBe(10);
    expect(summary.periodDays).toBe(31);
  });

  it('is over when billable hours pass the budget', () => {
    const summary = build({ rules: standardRules({ budgetHours: 8 }) });
    expect(summary.budget.billableBurnPct).toBe(118.8);
    expect(summary.budget.remainingHours).toBe(-1.5);
    expect(summary.budget.status).toBe('over');
    expect(summary.alerts.map((alert) => alert.code)).toContain('budget-over');
  });

  it('tracks a fixed-fee budget by amount', () => {
    const summary = build({ rules: standardRules({ budgetAmount: 800 }) });
    expect(summary.budget.amountBurnPct).toBe(118.8);
    expect(summary.budget.status).toBe('over');
  });

  it('does not project a period that has already ended', () => {
    const summary = build({ asOf: '2027-01-05' });
    expect(summary.budget.projectedHours).toBeNull();
    expect(summary.budget.status).toBe('ok');
  });

  it('reports unknown when no budget is configured', () => {
    const summary = build({ rules: standardRules({ budgetHours: null }) });
    expect(summary.budget.status).toBe('unknown');
    expect(summary.budget.billableBurnPct).toBeNull();
  });
});

describe('unbilled work', () => {
  it('lists billable issues that are not in the billed ledger', () => {
    const summary = build();
    expect(summary.unbilled).toHaveLength(1);
    expect(summary.unbilled[0]).toMatchObject({ key: 'ACME-1', billableHours: 9.5, revenue: 950, lastWorked: '2026-12-03' });
    expect(summary.revenue.unbilledAmount).toBe(950);
    expect(summary.alerts.map((alert) => alert.code)).toContain('unbilled-work');
  });

  it('excludes billed issues and internal work', () => {
    const summary = build({ billedIssueKeys: ['acme-1'] });
    expect(summary.unbilled).toHaveLength(0);
    expect(summary.revenue.unbilledAmount).toBe(0);
    expect(summary.issues.find((issue) => issue.key === 'ACME-1')?.billed).toBe(true);
  });
});

describe('daily and per-person rollups', () => {
  it('buckets hours per day and per classification', () => {
    const summary = build();
    const day = (date: string) => summary.daily.find((entry) => entry.date === date);
    expect(day('2026-12-02')).toMatchObject({ billableHours: 6, internalHours: 0 });
    expect(day('2026-12-04')).toMatchObject({ billableHours: 0, internalHours: 2 });
    expect(day('2026-12-05')).toMatchObject({ unclassifiedHours: 1.5 });
    expect(summary.daily).toHaveLength(31);
  });

  it('rolls hours up per worklog author', () => {
    const summary = build();
    expect(summary.assignees[0]).toMatchObject({ name: 'Dana', hours: 8, billableHours: 6, internalHours: 2, issueCount: 2 });
    expect(summary.assignees[1]).toMatchObject({ name: 'Min', hours: 5, billableHours: 3.5, unclassifiedHours: 1.5 });
  });
});

describe('empty periods', () => {
  it('produces a zero summary with a single info alert', () => {
    const summary = build({ worklogs: [] });
    expect(summary.totals.loggedHours).toBe(0);
    expect(summary.issues).toHaveLength(0);
    expect(summary.daily).toHaveLength(31);
    expect(summary.budget.billableBurnPct).toBe(0);
    expect(summary.alerts).toEqual([expect.objectContaining({ code: 'no-worklogs', level: 'info' })]);
  });
});

describe('rounding at scale', () => {
  it('does not drift over many small worklogs', () => {
    const many = Array.from({ length: 100 }, (_, index) =>
      makeWorklog({ issueKey: 'ACME-1', started: `2026-12-${String((index % 28) + 1).padStart(2, '0')}T10:00:00.000+0900`, minutes: 1 }),
    );
    const summary = build({ worklogs: many });
    expect(summary.totals.loggedHours).toBe(1.67);
    expect(summary.issues[0].hours).toBe(1.67);
  });
});
