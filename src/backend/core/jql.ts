/**
 * JQL construction for the worklog period query.
 *
 * Kept separate from the Jira client so the query shape can be unit tested (and
 * reviewed) without a Jira site: a wrong JQL string is the most likely way for a
 * billing number to come out silently wrong.
 */

import type { Period } from '../../shared/types';
import { assertIsoDate } from './dates';

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,19}$/;

export class JqlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JqlError';
  }
}

/** Validate a project key before it is interpolated into JQL. */
export function assertProjectKey(projectKey: unknown): string {
  const key = typeof projectKey === 'string' ? projectKey.trim().toUpperCase() : '';
  if (!PROJECT_KEY.test(key)) {
    throw new JqlError(`projectKey must be a Jira project key such as ACME (received: ${String(projectKey)})`);
  }
  return key;
}

/**
 * `worklogDate` is a real JQL field (the date a worklog was started), which lets
 * Jira do the period filtering instead of Closebook scanning every issue.
 */
export function buildWorklogPeriodJql(projectKey: string, period: Period): string {
  const key = assertProjectKey(projectKey);
  const from = assertIsoDate(period.from, 'fromDate');
  const to = assertIsoDate(period.to, 'toDate');
  return `project = "${key}" AND worklogDate >= "${from}" AND worklogDate <= "${to}" ORDER BY key ASC`;
}
