/**
 * The only module that talks to Jira.
 *
 * Design notes:
 * - Everything runs as the *invoking user* (`api.asUser()`), so Closebook can never
 *   read a project the person using it could not open in Jira themselves.
 * - Issue search uses the enhanced JQL endpoint (`/rest/api/3/search/jql`) with
 *   `nextPageToken` paging; the legacy `/rest/api/3/search` endpoint is being
 *   removed by Atlassian.
 * - Worklogs are fetched per issue with `startedAfter` / `startedBefore`, which
 *   pushes the date filter to Jira and keeps payloads small.
 * - Requests are bounded (`MAX_ISSUES`, `WORKLOG_CONCURRENCY`) so a 5-minute Forge
 *   function does not run out of time on a very large project.
 */

import api, { route } from '@forge/api';
import type { IssueMeta, Period, Worklog } from '../shared/types';
import { endOfDayInstantExclusive, startOfDayInstant } from './core/dates';
import { buildWorklogPeriodJql } from './core/jql';

export const MAX_ISSUES = 200;
const ISSUE_PAGE_SIZE = 100;
const WORKLOG_PAGE_SIZE = 100;
const WORKLOG_CONCURRENCY = 6;

const ISSUE_FIELDS = ['summary', 'issuetype', 'status', 'labels', 'components', 'assignee', 'timeoriginalestimate'];

export class JiraApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly path: string,
  ) {
    super(message);
    this.name = 'JiraApiError';
  }
}

interface RawIssue {
  key?: string;
  id?: string;
  fields?: {
    summary?: string;
    issuetype?: { name?: string };
    status?: { name?: string };
    labels?: string[];
    components?: Array<{ name?: string }>;
    assignee?: { accountId?: string; displayName?: string } | null;
    timeoriginalestimate?: number | null;
  };
}

interface RawWorklog {
  id?: string;
  author?: { accountId?: string; displayName?: string };
  started?: string;
  timeSpentSeconds?: number;
}

export interface FetchIssuesOptions {
  projectKey: string;
  period: Period;
  timezone: string;
}

export interface FetchIssuesResult {
  issues: IssueMeta[];
  worklogs: Worklog[];
  /** True when the project had more issues in the period than `MAX_ISSUES`. */
  truncated: boolean;
}

async function readJson<T>(response: { ok: boolean; status: number; text: () => Promise<string>; json: () => Promise<unknown> }, path: string): Promise<T> {
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new JiraApiError(`Jira request failed with ${response.status}: ${body.slice(0, 300)}`, response.status, path);
  }
  return (await response.json()) as T;
}

function mapIssue(raw: RawIssue): IssueMeta {
  const fields = raw.fields ?? {};
  return {
    key: raw.key ?? '',
    id: raw.id ?? '',
    summary: fields.summary ?? '',
    issueType: fields.issuetype?.name ?? 'Unknown',
    status: fields.status?.name ?? 'Unknown',
    labels: fields.labels ?? [],
    components: (fields.components ?? []).map((component) => component?.name ?? '').filter(Boolean),
    assigneeAccountId: fields.assignee?.accountId ?? null,
    assigneeName: fields.assignee?.displayName ?? null,
    originalEstimateSeconds: typeof fields.timeoriginalestimate === 'number' ? fields.timeoriginalestimate : null,
  };
}

/** Search the issues that have worklogs inside the period. */
export async function searchIssues(projectKey: string, period: Period): Promise<{ issues: IssueMeta[]; truncated: boolean }> {
  const jql = buildWorklogPeriodJql(projectKey, period);
  const issues: IssueMeta[] = [];
  let nextPageToken: string | undefined;
  let truncated = false;

  do {
    const params = new URLSearchParams({
      jql,
      maxResults: String(ISSUE_PAGE_SIZE),
      fields: ISSUE_FIELDS.join(','),
    });
    if (nextPageToken) {
      params.set('nextPageToken', nextPageToken);
    }
    const path = `/rest/api/3/search/jql?${params.toString()}`;
    const response = await api.asUser().requestJira(route`/rest/api/3/search/jql?${params}`, {
      headers: { Accept: 'application/json' },
    });
    const body = await readJson<{ issues?: RawIssue[]; nextPageToken?: string; isLast?: boolean }>(response, path);

    for (const raw of body.issues ?? []) {
      issues.push(mapIssue(raw));
      if (issues.length >= MAX_ISSUES) {
        truncated = true;
        break;
      }
    }

    nextPageToken = body.nextPageToken;
    if (body.isLast) {
      nextPageToken = undefined;
    }
  } while (nextPageToken && !truncated);

  return { issues, truncated };
}

/** All worklogs of one issue that started inside `[fromMs, toMs)`. */
export async function fetchIssueWorklogs(issueKey: string, period: Period, timezone: string): Promise<Worklog[]> {
  // Jira's `startedAfter` is exclusive, so a worklog that starts exactly at the
  // first instant of the period (00:00:00 on the first day) would be dropped.
  // One millisecond earlier keeps the range `[from, to)` our own filtering expects.
  const startedAfter = startOfDayInstant(period.from, timezone) - 1;
  const startedBefore = endOfDayInstantExclusive(period.to, timezone);
  const worklogs: Worklog[] = [];
  let startAt = 0;
  let total = Number.POSITIVE_INFINITY;

  while (startAt < total) {
    const params = new URLSearchParams({
      startAt: String(startAt),
      maxResults: String(WORKLOG_PAGE_SIZE),
      startedAfter: String(startedAfter),
      startedBefore: String(startedBefore),
    });
    const path = `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog?${params.toString()}`;
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/worklog?${params}`, {
      headers: { Accept: 'application/json' },
    });
    const body = await readJson<{ worklogs?: RawWorklog[]; total?: number }>(response, path);

    const page = body.worklogs ?? [];
    total = typeof body.total === 'number' ? body.total : startAt + page.length;
    for (const raw of page) {
      if (!raw.started) {
        continue;
      }
      worklogs.push({
        id: raw.id ?? `${issueKey}-${startAt}-${worklogs.length}`,
        issueKey,
        authorAccountId: raw.author?.accountId ?? 'unknown',
        authorName: raw.author?.displayName ?? 'Unassigned',
        started: raw.started,
        seconds: typeof raw.timeSpentSeconds === 'number' ? raw.timeSpentSeconds : 0,
      });
    }

    if (page.length === 0) {
      break;
    }
    startAt += page.length;
  }

  return worklogs;
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = new Array(Math.min(limit, items.length)).fill(null).map(async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

/** Issues + every worklog that belongs to the period. */
export async function fetchIssuesWithWorklogs(options: FetchIssuesOptions): Promise<FetchIssuesResult> {
  const { issues, truncated } = await searchIssues(options.projectKey, options.period);

  const perIssue = await mapWithConcurrency(issues, WORKLOG_CONCURRENCY, (issue) =>
    fetchIssueWorklogs(issue.key, options.period, options.timezone),
  );

  return { issues, worklogs: perIssue.flat(), truncated };
}

/** Project name for drafts, falling back to the key when the user cannot read it. */
export async function fetchProjectName(projectKey: string): Promise<string | null> {
  try {
    const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as { name?: string };
    return body.name ?? null;
  } catch {
    return null;
  }
}
