/**
 * Bridge calls for the Closebook panel.
 *
 * The panel only ever calls the app's own resolver (`invoke`); it never talks to
 * Jira directly, so the rules, rounding and ledger behave exactly as they do for
 * the MCP tools.
 */

import { invoke, view } from '@forge/bridge';
import type { BillingRules, BillingSummary, Period } from '../shared/types';

export type ResolverResult<T> = ({ ok: true } & T) | { ok: false; code?: string; error: string };

/**
 * A rules patch as the panel sends it: text fields arrive as strings and the
 * backend normalises them (`''` → not configured, `'1,000'` → 1000).
 */
export type RulesPatch = Record<string, unknown>;

export interface DashboardPayload {
  projectKey: string;
  from?: string;
  to?: string;
}

export interface DashboardData {
  summary: BillingSummary;
  rules: BillingRules;
  projectName: string | null;
  truncated: boolean;
  generatedAt: string;
}

export interface MarkBilledData {
  marked: Array<{ issueKey: string; billableHours: number }>;
  skipped: string[];
  period: Period;
}

export interface ProjectContext {
  projectKey: string | null;
  projectType?: string;
  siteUrl?: string;
}

interface ForgeContext {
  extension?: { project?: { key?: string; type?: string } };
  siteUrl?: string;
}

/** The Jira project the panel is rendered in. */
export async function loadContext(): Promise<ProjectContext> {
  try {
    const context = (await view.getContext()) as ForgeContext;
    return {
      projectKey: context.extension?.project?.key ?? null,
      projectType: context.extension?.project?.type,
      siteUrl: context.siteUrl,
    };
  } catch {
    return { projectKey: null };
  }
}

/**
 * `invoke` can return either the body or `{ body, metadata }`; Closebook never
 * asks for metadata, so this unwraps it once and gives every caller a plain result.
 */
async function call<T>(functionKey: string, payload: object = {}): Promise<ResolverResult<T>> {
  const response = await invoke<ResolverResult<T>>(functionKey, payload);
  if (response && typeof response === 'object' && 'body' in (response as Record<string, unknown>)) {
    return (response as { body: ResolverResult<T> }).body;
  }
  return response as ResolverResult<T>;
}

export function getDashboard(payload: DashboardPayload) {
  return call<DashboardData>('getDashboard', payload);
}

export function saveRules(projectKey: string, rules: RulesPatch) {
  return call<{ rules: BillingRules }>('saveRules', { projectKey, rules });
}

export function markBilled(payload: DashboardPayload & { issueKeys: string[]; note?: string }) {
  return call<MarkBilledData>('markBilled', payload);
}

export function reopenBilled(projectKey: string, issueKeys: string[]) {
  return call<{ removed: number }>('reopenBilled', { projectKey, issueKeys });
}

export function getClientUpdate(payload: DashboardPayload & { clientName?: string; authorName?: string }) {
  return call<{ text: string }>('getClientUpdate', payload);
}
