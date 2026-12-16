/**
 * Forge Key-Value Store access.
 *
 * Two kinds of data live here, both scoped to the installation by Forge itself
 * (no account or site identifier is needed in the key):
 *
 *   rules-<PROJECT>                 the billing rules for one Jira project
 *   billed-<PROJECT>-<ISSUE>        one record per issue that has been invoiced
 *
 * The billed ledger is what makes "unbilled work" knowable: Closebook never
 * writes to Jira issues, so marking work as billed is an app-side fact, stored per
 * issue so a query with `beginsWith` can page through it.
 */

import { kvs, WhereConditions } from '@forge/kvs';
import type { BilledIssueRecord, BillingRules, Period } from '../shared/types';
import { defaultRules, normalizeRules, type RulesInput } from './core/rules';

const RULES_PREFIX = 'rules-';
const BILLED_PREFIX = 'billed-';
const PAGE_LIMIT = 20;
const MAX_PAGES = 100;

export function rulesKey(projectKey: string): string {
  return `${RULES_PREFIX}${projectKey.toUpperCase()}`;
}

export function billedKey(projectKey: string, issueKey: string): string {
  return `${BILLED_PREFIX}${projectKey.toUpperCase()}-${issueKey.toUpperCase()}`;
}

/** Load the rules of a project, creating defaults for a project seen for the first time. */
export async function loadRules(projectKey: string): Promise<BillingRules> {
  const key = projectKey.toUpperCase();
  const stored = (await kvs.get<BillingRules>(rulesKey(key))) as Partial<BillingRules> | undefined;
  if (!stored || typeof stored !== 'object') {
    return defaultRules(key);
  }
  // Re-validate on read: a rule saved by an older version (or by hand) must not
  // be able to break a summary, and defaults fill any field added since.
  return normalizeRules({ ...stored, projectKey: key }, defaultRules(key));
}

/** Persist rules, returning what was actually stored. */
export async function saveRules(
  projectKey: string,
  input: RulesInput,
  updatedBy: string | null,
): Promise<BillingRules> {
  const key = projectKey.toUpperCase();
  const base = await loadRules(key);
  const normalized = normalizeRules({ ...input, projectKey: key }, base);
  const stored: BillingRules = {
    ...normalized,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy ?? null,
  };
  await kvs.set(rulesKey(key), stored);
  return stored;
}

/** Record that these issues were billed for a period. */
export async function markBilled(
  projectKey: string,
  entries: Array<{ issueKey: string; billableHours: number; note?: string | null }>,
  period: Period,
  billedAt: string = new Date().toISOString(),
): Promise<BilledIssueRecord[]> {
  const key = projectKey.toUpperCase();
  const records: BilledIssueRecord[] = entries.map((entry) => ({
    issueKey: entry.issueKey.toUpperCase(),
    billedAt,
    period,
    billableHours: entry.billableHours,
    note: entry.note ?? null,
  }));

  for (const record of records) {
    await kvs.set(billedKey(key, record.issueKey), record);
  }
  return records;
}

/** Remove issues from the billed ledger (reopen them as unbilled). */
export async function unmarkBilled(projectKey: string, issueKeys: string[]): Promise<number> {
  const key = projectKey.toUpperCase();
  let removed = 0;
  for (const issueKey of issueKeys) {
    await kvs.delete(billedKey(key, issueKey));
    removed += 1;
  }
  return removed;
}

/** Every billed issue of a project. */
export async function listBilled(projectKey: string): Promise<BilledIssueRecord[]> {
  const prefix = `${BILLED_PREFIX}${projectKey.toUpperCase()}-`;
  const records: BilledIssueRecord[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(PAGE_LIMIT);
    if (cursor) {
      query = query.cursor(cursor);
    }
    const result = await query.getMany();
    for (const item of result.results) {
      records.push(item.value as BilledIssueRecord);
    }
    if (!result.nextCursor) {
      break;
    }
    cursor = result.nextCursor;
  }

  return records;
}

/** Convenience: the issue keys that are already billed. */
export async function listBilledIssueKeys(projectKey: string): Promise<string[]> {
  const records = await listBilled(projectKey);
  return records.map((record) => record.issueKey);
}
