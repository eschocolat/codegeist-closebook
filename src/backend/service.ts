/**
 * Service layer: the one place that combines rules, Jira data and the billed
 * ledger into something the UI, the resolver and the Rovo actions can all use.
 */

import type { BilledIssueRecord, BillingRules, BillingSummary, Period } from '../shared/types';
import type { RulesInput } from './core/rules';
import { buildSummary } from './core/aggregate';
import { addDays, todayIn } from './core/dates';
import { resolvePeriod } from './core/period';
import { buildClientUpdate, type ClientUpdateOptions } from './core/render';
import { fetchIssuesWithWorklogs, fetchProjectName } from './jira';
import { listBilled, listBilledIssueKeys, loadRules, markBilled, saveRules, unmarkBilled } from './store';

export class ServiceError extends Error {
  constructor(
    message: string,
    readonly code: 'VALIDATION' | 'NOT_FOUND' | 'FORBIDDEN' | 'JIRA' | 'UNKNOWN',
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export interface PeriodQuery {
  projectKey: string;
  from?: string;
  to?: string;
}

export interface ProjectSnapshot {
  rules: BillingRules;
  summary: BillingSummary;
  projectName: string | null;
  truncated: boolean;
}

/** Load rules, issues, worklogs and the ledger, then build the summary. */
export async function loadSnapshot(query: PeriodQuery, options: { asOf?: string } = {}): Promise<ProjectSnapshot> {
  const rules = await loadRules(query.projectKey);
  const asOf = options.asOf ?? todayIn(rules.timezone);
  const period = resolvePeriod({ from: query.from, to: query.to }, asOf);

  const [{ issues, worklogs, truncated }, billedIssueKeys, projectName] = await Promise.all([
    fetchIssuesWithWorklogs({ projectKey: rules.projectKey, period, timezone: rules.timezone }),
    listBilledIssueKeys(rules.projectKey),
    fetchProjectName(rules.projectKey),
  ]);

  const summary = buildSummary({
    projectKey: rules.projectKey,
    period,
    timezone: rules.timezone,
    asOf,
    rules,
    issues,
    worklogs,
    billedIssueKeys,
  });

  return { rules, summary, projectName, truncated };
}

/** The period used by "what is unbilled" when no dates are given: the lookback window. */
export async function loadUnbilledSnapshot(projectKey: string, options: { asOf?: string } = {}): Promise<ProjectSnapshot> {
  const rules = await loadRules(projectKey);
  const asOf = options.asOf ?? todayIn(rules.timezone);
  const from = addDays(asOf, -(Math.max(1, rules.unbilledLookbackDays) - 1));
  return loadSnapshot({ projectKey: rules.projectKey, from, to: asOf }, { asOf });
}

export async function updateRules(
  projectKey: string,
  input: RulesInput,
  updatedBy: string | null,
): Promise<BillingRules> {
  try {
    return await saveRules(projectKey, input, updatedBy);
  } catch (error) {
    if (error instanceof Error) {
      throw new ServiceError(error.message, 'VALIDATION');
    }
    throw error;
  }
}

/** Mark issues as billed, using the hours Closebook counted for that period. */
export async function markIssuesBilled(
  query: PeriodQuery,
  issueKeys: string[],
  note: string | null = null,
): Promise<{ marked: BilledIssueRecord[]; period: Period; skipped: string[] }> {
  const wanted = new Set(issueKeys.map((key) => key.trim().toUpperCase()).filter(Boolean));
  if (wanted.size === 0) {
    throw new ServiceError('Select at least one issue to mark as billed.', 'VALIDATION');
  }

  const snapshot = await loadSnapshot(query);
  const matched = snapshot.summary.issues.filter((issue) => wanted.has(issue.key.toUpperCase()));
  const skipped = [...wanted].filter((key) => !matched.some((issue) => issue.key.toUpperCase() === key));

  if (matched.length === 0) {
    throw new ServiceError('None of the selected issues have worklogs in that period.', 'VALIDATION');
  }

  const marked = await markBilled(
    snapshot.rules.projectKey,
    matched.map((issue) => ({ issueKey: issue.key, billableHours: issue.billableHours, note })),
    snapshot.summary.period,
  );

  return { marked, period: snapshot.summary.period, skipped };
}

export async function reopenIssues(projectKey: string, issueKeys: string[]): Promise<number> {
  return unmarkBilled(projectKey, issueKeys);
}

export async function loadBilledLedger(projectKey: string): Promise<BilledIssueRecord[]> {
  return listBilled(projectKey);
}

export async function loadClientUpdate(
  query: PeriodQuery,
  options: ClientUpdateOptions = {},
): Promise<{ text: string; summary: BillingSummary; projectName: string | null }> {
  const snapshot = await loadSnapshot(query);
  const text = buildClientUpdate(snapshot.summary, {
    projectName: options.projectName ?? snapshot.projectName,
    clientName: options.clientName,
    authorName: options.authorName,
  });
  return { text, summary: snapshot.summary, projectName: snapshot.projectName };
}
