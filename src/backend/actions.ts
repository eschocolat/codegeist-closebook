/**
 * The four Rovo actions exposed as MCP tools through the `rovo:mcp` module.
 *
 * Contract for an action function:
 *   (payload, context) => string
 * The returned text is what the agent (or the MCP client) receives, so every
 * answer is self-describing: project, period, figures, how they were classified,
 * and any caveat that could change the reader's decision.
 *
 * Validation problems are returned as readable text rather than thrown, so an
 * agent can correct its own input instead of surfacing a stack trace to the user.
 */

import { buildClientUpdate, renderSummaryText, renderUnbilledText, renderVarianceText } from './core/render';
import { JiraApiError } from './jira';
import { loadSnapshot, loadUnbilledSnapshot, ServiceError, type PeriodQuery } from './service';
import type { BillingRules, BillingSummary } from '../shared/types';

export type ActionPayload = Record<string, unknown>;

export interface ActionInvocationContext {
  accountId?: string;
}

function readString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim() !== '') {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

/** Project key from the tool input, falling back to the Jira context of the call. */
function projectKeyFrom(payload: ActionPayload): string {
  const direct = readString(payload.projectKey);
  const context = payload.context as { jira?: { projectKey?: string } } | undefined;
  const fromContext = readString(context?.jira?.projectKey);
  const key = direct ?? fromContext;
  if (!key) {
    throw new ServiceError(
      'A projectKey is required, for example {"projectKey": "ACME", "fromDate": "2026-12-01", "toDate": "2026-12-31"}.',
      'VALIDATION',
    );
  }
  return key;
}

function periodFrom(payload: ActionPayload): PeriodQuery {
  return {
    projectKey: projectKeyFrom(payload),
    from: readString(payload.fromDate) ?? readString(payload.from),
    to: readString(payload.toDate) ?? readString(payload.to),
  };
}

function failure(error: unknown): string {
  if (error instanceof ServiceError) {
    return `Closebook could not complete the request: ${error.message}`;
  }
  if (error instanceof JiraApiError) {
    if (error.status === 401 || error.status === 403) {
      return `Closebook could not read this Jira project: the calling user does not have permission (${error.status}). Ask someone who can browse the project to run the tool, or check the app's scopes.`;
    }
    if (error.status === 404) {
      return `Closebook could not find that Jira project or issue (${error.status}). Check the project key.`;
    }
    return `Closebook hit a Jira error: ${error.message}`;
  }
  if (error instanceof Error) {
    return `Closebook could not complete the request: ${error.message}`;
  }
  return 'Closebook could not complete the request for an unknown reason.';
}

function truncationNote(truncated: boolean): string {
  return truncated
    ? '\n\nNote: the project had more issues in this period than Closebook analyses in one call. Narrow the date range to get complete figures.'
    : '';
}

function carveOut(summary: BillingSummary, rules: BillingRules, truncated: boolean): string {
  return `${renderSummaryText(summary, rules)}${truncationNote(truncated)}`;
}

/**
 * get_billing_summary — hours, billable split, budget burn and margin for a period.
 */
export async function getBillingSummary(payload: ActionPayload = {}): Promise<string> {
  try {
    const snapshot = await loadSnapshot(periodFrom(payload));
    return carveOut(snapshot.summary, snapshot.rules, snapshot.truncated);
  } catch (error) {
    return failure(error);
  }
}

/**
 * list_unbilled_work — billable issues with logged time that are not marked as billed.
 * With no dates it uses the project's lookback window (default 45 days).
 */
export async function listUnbilledWork(payload: ActionPayload = {}): Promise<string> {
  try {
    const hasDates = Boolean(readString(payload.fromDate) ?? readString(payload.from) ?? readString(payload.toDate) ?? readString(payload.to));
    const query = periodFrom(payload);
    const snapshot = hasDates
      ? await loadSnapshot(query)
      : await loadUnbilledSnapshot(query.projectKey);
    return `${renderUnbilledText(snapshot.summary)}${truncationNote(snapshot.truncated)}`;
  } catch (error) {
    return failure(error);
  }
}

/**
 * draft_client_update — a deterministic Markdown summary you can paste into an email.
 */
export async function draftClientUpdate(payload: ActionPayload = {}): Promise<string> {
  try {
    const snapshot = await loadSnapshot(periodFrom(payload));
    return buildClientUpdate(snapshot.summary, {
      projectName: readString(payload.projectName) ?? snapshot.projectName,
      clientName: readString(payload.clientName),
      authorName: readString(payload.authorName),
    });
  } catch (error) {
    return failure(error);
  }
}

/**
 * explain_budget_variance — why the budget is where it is: the drivers, the
 * internal leakage, the unclassified remainder and the month-end projection.
 */
export async function explainBudgetVariance(payload: ActionPayload = {}): Promise<string> {
  try {
    const snapshot = await loadSnapshot(periodFrom(payload));
    return `${renderVarianceText(snapshot.summary)}${truncationNote(snapshot.truncated)}`;
  } catch (error) {
    return failure(error);
  }
}

/** Exported for the unit tests that exercise the action contract. */
export const actionHandlers = {
  getBillingSummary,
  listUnbilledWork,
  draftClientUpdate,
  explainBudgetVariance,
};
