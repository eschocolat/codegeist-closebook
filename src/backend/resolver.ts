/**
 * UI resolver for the Jira project page.
 *
 * The frontend never talks to Jira directly through the bridge: every read and
 * write goes through these functions so the same rules, ledger and rounding apply
 * to the panel, to the MCP tools and to the tests.
 *
 * Responses are `{ ok: true, ... }` / `{ ok: false, error }` rather than thrown
 * errors, because a thrown resolver error reaches the UI as an opaque failure.
 */

import Resolver from '@forge/resolver';
import type { RulesInput } from './core/rules';
import { buildClientUpdate } from './core/render';
import {
  ServiceError,
  markIssuesBilled,
  loadSnapshot,
  reopenIssues,
  updateRules,
} from './service';

export type ResolverPayload = Record<string, unknown>;

export interface ResolverRequest {
  payload?: ResolverPayload;
  context?: { accountId?: string; principal?: string };
}

function readString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim() !== '') {
    return value.trim();
  }
  return undefined;
}

function readStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function requireProjectKey(payload: ResolverPayload): string {
  const key = readString(payload.projectKey);
  if (!key) {
    throw new ServiceError('projectKey is required', 'VALIDATION');
  }
  return key;
}

function currentMonthQuery(payload: ResolverPayload) {
  return {
    projectKey: requireProjectKey(payload),
    from: readString(payload.from),
    to: readString(payload.to),
  };
}

function errorResponse(error: unknown) {
  if (error instanceof ServiceError) {
    return { ok: false as const, code: error.code, error: error.message };
  }
  if (error instanceof Error) {
    return { ok: false as const, code: 'UNKNOWN' as const, error: error.message };
  }
  return { ok: false as const, code: 'UNKNOWN' as const, error: 'Unexpected error' };
}

const resolver = new Resolver();

/** Everything the dashboard needs for one period. */
resolver.define('getDashboard', async (req: ResolverRequest) => {
  try {
    const payload = req.payload ?? {};
    const snapshot = await loadSnapshot(currentMonthQuery(payload));
    return {
      ok: true as const,
      summary: snapshot.summary,
      rules: snapshot.rules,
      projectName: snapshot.projectName,
      truncated: snapshot.truncated,
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    return errorResponse(error);
  }
});

/** Save the billing rules of the current project. */
resolver.define('saveRules', async (req: ResolverRequest) => {
  try {
    const payload = req.payload ?? {};
    const projectKey = requireProjectKey(payload);
    const rulesInput = (payload.rules ?? payload) as RulesInput;
    const rules = await updateRules(projectKey, rulesInput, req.context?.accountId ?? null);
    return { ok: true as const, rules };
  } catch (error) {
    return errorResponse(error);
  }
});

/** Mark issues as billed (they disappear from "unbilled work"). */
resolver.define('markBilled', async (req: ResolverRequest) => {
  try {
    const payload = req.payload ?? {};
    const query = currentMonthQuery(payload);
    const issueKeys = readStringList(payload.issueKeys);
    const result = await markIssuesBilled(query, issueKeys, readString(payload.note) ?? null);
    return {
      ok: true as const,
      marked: result.marked,
      skipped: result.skipped,
      period: result.period,
    };
  } catch (error) {
    return errorResponse(error);
  }
});

/** Reopen issues that were marked as billed by mistake. */
resolver.define('reopenBilled', async (req: ResolverRequest) => {
  try {
    const payload = req.payload ?? {};
    const projectKey = requireProjectKey(payload);
    const removed = await reopenIssues(projectKey, readStringList(payload.issueKeys));
    return { ok: true as const, removed };
  } catch (error) {
    return errorResponse(error);
  }
});

/** Deterministic client update draft for the current period. */
resolver.define('getClientUpdate', async (req: ResolverRequest) => {
  try {
    const payload = req.payload ?? {};
    const snapshot = await loadSnapshot(currentMonthQuery(payload));
    const text = buildClientUpdate(snapshot.summary, {
      projectName: readString(payload.projectName) ?? snapshot.projectName,
      clientName: readString(payload.clientName),
      authorName: readString(payload.authorName),
    });
    return { ok: true as const, text };
  } catch (error) {
    return errorResponse(error);
  }
});

export const handler = resolver.getDefinitions();
