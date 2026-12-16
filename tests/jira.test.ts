/**
 * Boundary tests for the Jira worklog reader.
 *
 * Jira's `startedAfter` / `startedBefore` filters are both exclusive, while
 * Closebook works with the half-open range `[startOfFirstDay, startOfDayAfterLast)`.
 * The fake Jira below applies Jira's own exclusive semantics to the parameters we
 * send, so a worklog logged at exactly 00:00:00 on the first day of the period
 * only comes back when the request widens the lower bound by a millisecond.
 */

import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  requests: [] as string[],
  worklogs: [] as Array<{ id: string; started: string; seconds: number }>,
}));

vi.mock('@forge/api', () => {
  const route = (strings: TemplateStringsArray, ...values: unknown[]) => {
    let out = strings[0];
    values.forEach((value, index) => {
      const rendered = value instanceof URLSearchParams ? value.toString() : String(value);
      out += rendered + strings[index + 1];
    });
    return { value: out };
  };

  const ok = (body: unknown) => ({
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });

  return {
    default: {
      asUser: () => ({
        requestJira: async (target: string | { value: string }) => {
          const path = typeof target === 'string' ? target : target.value;
          h.requests.push(path);
          const query = new URL(path, 'https://example.invalid').searchParams;
          const startedAfter = Number(query.get('startedAfter'));
          const startedBefore = Number(query.get('startedBefore'));
          const worklogs = h.worklogs
            .filter((worklog) => {
              const started = Date.parse(worklog.started.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
              // Jira's own document semantics: strictly after / strictly before.
              return started > startedAfter && started < startedBefore;
            })
            .map((worklog) => ({
              id: worklog.id,
              author: { accountId: 'acc-1', displayName: 'Eschocolat' },
              started: worklog.started,
              timeSpentSeconds: worklog.seconds,
            }));
          return ok({ worklogs, total: worklogs.length });
        },
      }),
    },
    route,
  };
});

import { fetchIssueWorklogs } from '../src/backend/jira';
import { endOfDayInstantExclusive, startOfDayInstant } from '../src/backend/core/dates';

const PERIOD = { from: '2026-12-01', to: '2026-12-31' };
const KST = 'Asia/Seoul';

describe('fetchIssueWorklogs', () => {
  it('sends a lower bound one millisecond before the first day so midnight is not dropped', async () => {
    h.requests = [];
    h.worklogs = [];
    await fetchIssueWorklogs('KAN-4', PERIOD, KST);

    const path = h.requests[0];
    const query = new URL(path, 'https://example.invalid').searchParams;
    expect(Number(query.get('startedAfter'))).toBe(startOfDayInstant(PERIOD.from, KST) - 1);
    expect(Number(query.get('startedBefore'))).toBe(endOfDayInstantExclusive(PERIOD.to, KST));
  });

  it('keeps a worklog that starts exactly at the first instant of the period', async () => {
    h.requests = [];
    h.worklogs = [
      { id: 'midnight', started: '2026-12-01T00:00:00.000+0900', seconds: 3600 },
      { id: 'later', started: '2026-12-01T09:00:00.000+0900', seconds: 7200 },
      { id: 'before', started: '2026-11-30T23:59:59.999+0900', seconds: 1800 },
      { id: 'after-end', started: '2027-01-01T00:00:00.000+0900', seconds: 900 },
    ];

    const worklogs = await fetchIssueWorklogs('KAN-4', PERIOD, KST);
    expect(worklogs.map((worklog) => worklog.id)).toEqual(['midnight', 'later']);
  });

  it('honours a non-UTC timezone boundary', async () => {
    h.requests = [];
    h.worklogs = [
      // 2026-12-01 00:00 in New York is 05:00 UTC: inside the New York period.
      { id: 'ny-first-instant', started: '2026-12-01T00:00:00.000-0500', seconds: 3600 },
      // Still 30 Nov in New York, so outside the period.
      { id: 'utc-dec-1', started: '2026-12-01T04:30:00.000+0000', seconds: 3600 },
    ];

    const worklogs = await fetchIssueWorklogs('KAN-4', PERIOD, 'America/New_York');
    expect(worklogs.map((worklog) => worklog.id)).toEqual(['ny-first-instant']);
  });
});
