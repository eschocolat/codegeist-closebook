/**
 * Integration tests for the Forge-facing layer.
 *
 * `@forge/kvs` and `@forge/api` are replaced with an in-memory store and a fake
 * Jira, so the whole chain — action → service → Jira paging → classification →
 * KVS ledger → text output — runs in plain Node.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  request: (async () => {
    throw new Error('no fake Jira installed');
  }) as (path: string) => Promise<FakeResponse>,
  searchPages: [] as Array<{ issues: unknown[]; nextPageToken?: string }>,
}));

interface FakeResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
}

vi.mock('@forge/kvs', () => {
  const makeQuery = () => {
    let prefix = '';
    let limit = 20;
    let cursor: string | undefined;
    const query = {
      where: (_field: string, condition: { value: string }) => {
        prefix = condition.value;
        return query;
      },
      limit: (value: number) => {
        limit = value;
        return query;
      },
      cursor: (value: string) => {
        cursor = value;
        return query;
      },
      getMany: async () => {
        const keys = [...h.store.keys()].filter((key) => key.startsWith(prefix)).sort();
        const start = cursor ? Number(cursor) : 0;
        const page = keys.slice(start, start + limit);
        const nextCursor = start + page.length < keys.length ? String(start + page.length) : undefined;
        return { results: page.map((key) => ({ key, value: h.store.get(key) })), nextCursor };
      },
    };
    return query;
  };

  return {
    kvs: {
      get: async (key: string) => h.store.get(key),
      set: async (key: string, value: unknown) => {
        h.store.set(key, value);
      },
      delete: async (key: string) => {
        h.store.delete(key);
      },
      query: () => makeQuery(),
    },
    WhereConditions: { beginsWith: (value: string) => ({ value }) },
  };
});

vi.mock('@forge/api', () => {
  const route = (strings: TemplateStringsArray, ...values: unknown[]) => {
    let out = strings[0];
    values.forEach((value, index) => {
      const rendered = value instanceof URLSearchParams ? value.toString() : String(value);
      out += rendered + strings[index + 1];
    });
    return { value: out };
  };

  return {
    default: {
      asUser: () => ({
        requestJira: (target: string | { value: string }) => h.request(typeof target === 'string' ? target : target.value),
      }),
    },
    route,
  };
});

import { getBillingSummary, listUnbilledWork, draftClientUpdate, explainBudgetVariance } from '../src/backend/actions';
import { loadSnapshot, markIssuesBilled, updateRules } from '../src/backend/service';
import { loadRules } from '../src/backend/store';

function ok(body: unknown): FakeResponse {
  return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
}

function fail(status: number, message: string): FakeResponse {
  return { ok: false, status, json: async () => ({}), text: async () => message };
}

const ISSUE_ROWS = [
  {
    id: '10001',
    key: 'ACME-1',
    fields: {
      summary: 'Checkout rework',
      issuetype: { name: 'Story' },
      status: { name: 'In Progress' },
      labels: ['billable'],
      components: [{ name: 'Delivery' }],
      assignee: { accountId: 'acc-dana', displayName: 'Dana' },
      timeoriginalestimate: 36000,
    },
  },
  {
    id: '10002',
    key: 'ACME-2',
    fields: {
      summary: 'Internal tooling',
      issuetype: { name: 'Task' },
      status: { name: 'Done' },
      labels: ['internal'],
      components: [],
      assignee: null,
      timeoriginalestimate: null,
    },
  },
];

const WORKLOGS: Record<string, unknown[]> = {
  'ACME-1': [
    {
      id: 'w1',
      author: { accountId: 'acc-dana', displayName: 'Dana' },
      started: '2026-12-02T10:00:00.000+0900',
      timeSpentSeconds: 21600,
    },
    {
      id: 'w2',
      author: { accountId: 'acc-min', displayName: 'Min' },
      started: '2026-12-03T10:00:00.000+0900',
      timeSpentSeconds: 12600,
    },
  ],
  'ACME-2': [
    {
      id: 'w3',
      author: { accountId: 'acc-dana', displayName: 'Dana' },
      started: '2026-12-04T10:00:00.000+0900',
      timeSpentSeconds: 7200,
    },
  ],
};

let searchCalls = 0;

beforeEach(() => {
  h.store.clear();
  searchCalls = 0;
  h.searchPages = [];
  h.request = async (path) => {
    if (path.startsWith('/rest/api/3/search/jql')) {
      searchCalls += 1;
      if (h.searchPages.length > 0) {
        const page = h.searchPages.shift() as { issues: unknown[]; nextPageToken?: string };
        return ok({ issues: page.issues, nextPageToken: page.nextPageToken, isLast: !page.nextPageToken });
      }
      return ok({ issues: ISSUE_ROWS, isLast: true });
    }
    const worklogMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/worklog/.exec(path);
    if (worklogMatch) {
      const key = decodeURIComponent(worklogMatch[1]);
      const worklogs = WORKLOGS[key] ?? [];
      return ok({ worklogs, total: worklogs.length });
    }
    if (path.startsWith('/rest/api/3/project/')) {
      return ok({ name: 'Acme Renewal' });
    }
    return fail(404, 'not found');
  };
});

const DEC = { fromDate: '2026-12-01', toDate: '2026-12-31' };

describe('get_billing_summary', () => {
  it('reads Jira as the user and renders the billing summary', async () => {
    const text = await getBillingSummary({ projectKey: 'ACME', ...DEC });
    expect(text).toContain('Closebook billing summary — ACME');
    expect(text).toContain('Logged: 11.5 h across 2 issues and 2 people');
    expect(text).toContain('Billable: 9.5 h (82.6%)');
    expect(text).toContain('ACME-1 — Checkout rework — 9.5 h (9.5 h billable, billable; label: billable (heuristic))');
    expect(text).toContain('Rules in effect:');
  });

  it('pages through the enhanced search endpoint', async () => {
    h.searchPages = [
      { issues: [ISSUE_ROWS[0]], nextPageToken: 'page-2' },
      { issues: [ISSUE_ROWS[1]] },
    ];
    const text = await getBillingSummary({ projectKey: 'ACME', ...DEC });
    expect(searchCalls).toBe(2);
    expect(text).toContain('ACME-2');
  });

  it('returns a readable message instead of throwing on bad input', async () => {
    const text = await getBillingSummary({});
    expect(text).toBe(
      'Closebook could not complete the request: A projectKey is required, for example {"projectKey": "ACME", "fromDate": "2026-12-01", "toDate": "2026-12-31"}.',
    );
  });

  it('explains a permission failure in terms the agent can act on', async () => {
    h.request = async () => fail(403, '{"errorMessages":["No permission"]}');
    const text = await getBillingSummary({ projectKey: 'ACME', ...DEC });
    expect(text).toContain('does not have permission (403)');
  });

  it('uses the Jira context when the agent omits the project key', async () => {
    const text = await getBillingSummary({ context: { jira: { projectKey: 'ACME' } }, ...DEC });
    expect(text).toContain('Closebook billing summary — ACME');
  });
});

describe('list_unbilled_work', () => {
  it('lists billable work that is not marked as billed', async () => {
    const text = await listUnbilledWork({ projectKey: 'ACME', ...DEC });
    expect(text).toContain('Unbilled billable work — ACME');
    expect(text).toContain('1 issue with 9.5 h of billable work has not been marked as billed');
    expect(text).toContain('ACME-1 — Checkout rework — 9.5 h — last worked 2026-12-03');
    expect(text).not.toContain('Potential unbilled value');
  });

  it('keeps the billed ledger in KVS so marked issues disappear', async () => {
    await markIssuesBilled({ projectKey: 'ACME', from: DEC.fromDate, to: DEC.toDate }, ['ACME-1']);
    expect([...h.store.keys()]).toContain('billed-ACME-ACME-1');

    const text = await listUnbilledWork({ projectKey: 'ACME', ...DEC });
    expect(text).toContain('Nothing is waiting to be billed');
  });

  it('only marks issues that had work in the period', async () => {
    const result = await markIssuesBilled(
      { projectKey: 'ACME', from: DEC.fromDate, to: DEC.toDate },
      ['ACME-1', 'ACME-404'],
    );
    expect(result.marked.map((record) => record.issueKey)).toEqual(['ACME-1']);
    expect(result.skipped).toEqual(['ACME-404']);
  });

  it('refuses an empty selection', async () => {
    await expect(
      markIssuesBilled({ projectKey: 'ACME', from: DEC.fromDate, to: DEC.toDate }, []),
    ).rejects.toThrow(/Select at least one issue/);
  });
});

describe('draft_client_update', () => {
  it('uses the Jira project name and the requested greeting', async () => {
    const text = await draftClientUpdate({ projectKey: 'ACME', ...DEC, clientName: 'Dana' });
    expect(text).toContain('# Acme Renewal — billing update for December 2026');
    expect(text).toContain('Hi Dana,');
    expect(text).toContain('| ACME-1 | Checkout rework | Dana | 9.5 |');
  });
});

describe('explain_budget_variance', () => {
  it('explains the burn once a budget is configured', async () => {
    await updateRules('ACME', { budgetHours: 8, hourlyRate: 100 }, null);
    const text = await explainBudgetVariance({ projectKey: 'ACME', ...DEC });
    expect(text).toContain('Budget variance — ACME');
    expect(text).toContain('9.5 h billable against a 8 h budget');
    expect(text).toContain('Status: over');
    expect(text).toContain('Largest billable consumers');
  });

  it('says there is nothing to explain without a budget', async () => {
    const text = await explainBudgetVariance({ projectKey: 'ACME', ...DEC });
    expect(text).toContain('No budget is configured');
  });
});

describe('rules persistence', () => {
  it('saves rules and reads them back validated', async () => {
    await updateRules('acme', { hourlyRate: '150', billableLabels: 'Billable, client', budgetHours: 40 }, 'acc-dana');
    const rules = await loadRules('ACME');
    expect(rules.hourlyRate).toBe(150);
    expect(rules.billableLabels).toEqual(['billable', 'client']);
    expect(rules.budgetHours).toBe(40);
    expect(rules.updatedBy).toBe('acc-dana');
  });

  it('applies saved rules to the next summary', async () => {
    await updateRules('ACME', { hourlyRate: 200, budgetHours: 40 }, null);
    const snapshot = await loadSnapshot({ projectKey: 'ACME', from: DEC.fromDate, to: DEC.toDate });
    expect(snapshot.summary.revenue.billableAmount).toBe(1900);
    expect(snapshot.summary.budget.billableBurnPct).toBe(23.8);
  });

  it('rejects invalid rules with a validation code', async () => {
    await expect(updateRules('ACME', { hourlyRate: -5 }, null)).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('falls back to the current month when no dates are given', async () => {
    const snapshot = await loadSnapshot({ projectKey: 'ACME' });
    expect(snapshot.summary.period.from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(snapshot.summary.period.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
