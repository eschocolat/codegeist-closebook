/** Shared fixtures for the Closebook unit tests. */

import type { BillingRules, BillingSummary, IssueMeta, Worklog } from '../src/shared/types';
import { buildSummary } from '../src/backend/core/aggregate';
import { normalizeRules } from '../src/backend/core/rules';

export const PROJECT = 'ACME';

export function makeRules(overrides: Partial<BillingRules> = {}): BillingRules {
  return normalizeRules({ projectKey: PROJECT, ...overrides });
}

export function makeIssue(overrides: Partial<IssueMeta> & { key: string }): IssueMeta {
  return {
    id: overrides.id ?? `1000${overrides.key.replace(/\D/g, '')}`,
    summary: 'A piece of work',
    issueType: 'Task',
    status: 'In Progress',
    labels: [],
    components: [],
    assigneeAccountId: null,
    assigneeName: null,
    originalEstimateSeconds: null,
    ...overrides,
  };
}

let worklogCounter = 0;

export function makeWorklog(input: { issueKey: string; started: string; minutes: number } & Partial<Worklog>): Worklog {
  worklogCounter += 1;
  return {
    id: input.id ?? `w-${worklogCounter}`,
    issueKey: input.issueKey,
    authorAccountId: input.authorAccountId ?? 'acc-dana',
    authorName: input.authorName ?? 'Dana',
    started: input.started,
    seconds: Math.round(input.minutes * 60),
  };
}

export const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

/** A representative December for ACME: 9.5 h billable, 2 h internal, 1.5 h unknown. */
export function standardSummary(
  overrides: { rules?: Partial<BillingRules>; asOf?: string; billedIssueKeys?: string[] } = {},
): BillingSummary {
  const rules = makeRules({
    timezone: 'Asia/Seoul',
    hourlyRate: 100,
    costRate: 40,
    budgetHours: 20,
    billableLabels: ['billable'],
    internalLabels: ['internal'],
    ...overrides.rules,
  });

  const issues: IssueMeta[] = [
    makeIssue({ key: 'ACME-1', summary: 'Checkout rework', labels: ['billable'], assigneeName: 'Dana', issueType: 'Story' }),
    makeIssue({ key: 'ACME-2', summary: 'Internal tooling', labels: ['internal'] }),
    makeIssue({ key: 'ACME-3', summary: 'Kickoff workshop' }),
  ];

  const worklogs: Worklog[] = [
    makeWorklog({ issueKey: 'ACME-1', started: '2026-12-02T10:00:00.000+0900', minutes: 360, authorAccountId: 'acc-dana', authorName: 'Dana' }),
    makeWorklog({ issueKey: 'ACME-1', started: '2026-12-03T10:00:00.000+0900', minutes: 210, authorAccountId: 'acc-min', authorName: 'Min' }),
    makeWorklog({ issueKey: 'ACME-2', started: '2026-12-04T10:00:00.000+0900', minutes: 120, authorAccountId: 'acc-dana', authorName: 'Dana' }),
    makeWorklog({ issueKey: 'ACME-3', started: '2026-12-05T10:00:00.000+0900', minutes: 90, authorAccountId: 'acc-min', authorName: 'Min' }),
  ];

  return buildSummary({
    projectKey: PROJECT,
    period: DECEMBER,
    timezone: rules.timezone,
    asOf: overrides.asOf ?? '2026-12-10',
    rules,
    issues,
    worklogs,
    billedIssueKeys: overrides.billedIssueKeys ?? [],
  });
}
