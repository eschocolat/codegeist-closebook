/**
 * Billing rules: defaults, validation and normalisation.
 *
 * Rules are stored per Jira project (Forge KVS) and are the only way a team tells
 * Closebook what "billable" means for them. When a project has not configured
 * anything yet, the heuristic lists below are used and every match is reported as
 * `source: 'heuristic'` so the dashboard can say "guessed, please review".
 */

import type { BillingRules } from '../../shared/types';
import { isValidTimeZone } from './dates';

export class RulesValidationError extends Error {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
    this.name = 'RulesValidationError';
  }
}

/** Currency used when a project has not picked one. */
export const DEFAULT_CURRENCY = 'USD';
export const DEFAULT_TIMEZONE = 'UTC';
export const DEFAULT_LOOKBACK_DAYS = 45;

/** Labels that usually mark customer-facing work. */
export const HEURISTIC_BILLABLE_LABELS = [
  'billable',
  'client',
  'client-work',
  'customer',
  'customer-work',
  'invoice',
  'invoiced',
];

/** Labels that usually mark overhead. Internal always wins over billable. */
export const HEURISTIC_INTERNAL_LABELS = [
  'internal',
  'non-billable',
  'nonbillable',
  'overhead',
  'admin',
  'rnd',
  'r-and-d',
  'pto',
  'leave',
  'holiday',
];

export const HEURISTIC_BILLABLE_COMPONENTS = ['client', 'customer', 'delivery'];
export const HEURISTIC_INTERNAL_COMPONENTS = ['internal', 'admin', 'r&d', 'rnd', 'sales', 'operations'];

// Issue types are deliberately *not* guessed: an Epic or a Bug is billable or
// internal depending on the customer, so only explicit project rules decide.

export function defaultRules(projectKey: string): BillingRules {
  return {
    projectKey,
    currency: DEFAULT_CURRENCY,
    timezone: DEFAULT_TIMEZONE,
    billableLabels: [],
    internalLabels: [],
    billableComponents: [],
    internalComponents: [],
    billableIssueTypes: [],
    internalIssueTypes: [],
    hourlyRate: null,
    costRate: null,
    budgetHours: null,
    budgetAmount: null,
    unbilledLookbackDays: DEFAULT_LOOKBACK_DAYS,
    useHeuristics: true,
    updatedAt: null,
    updatedBy: null,
  };
}

function toTextList(value: unknown, field: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  const raw = Array.isArray(value) ? value : String(value).split(',');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (item === null || item === undefined) {
      continue;
    }
    const text = String(item).trim();
    if (text === '') {
      continue;
    }
    if (text.length > 64) {
      throw new RulesValidationError(`${field} entries must be 64 characters or fewer`, field);
    }
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(text);
    }
  }
  return out;
}

/** Labels are matched case-insensitively, so they are stored lower-cased. */
function toLabelList(value: unknown, field: string): string[] {
  return toTextList(value, field).map((label) => label.toLowerCase());
}

function toOptionalNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  if (!Number.isFinite(num)) {
    throw new RulesValidationError(`${field} must be a number`, field);
  }
  if (num < 0) {
    throw new RulesValidationError(`${field} must not be negative`, field);
  }
  return num;
}

function toCurrency(value: unknown): string {
  if (value === undefined || value === null || String(value).trim() === '') {
    return DEFAULT_CURRENCY;
  }
  const code = String(value).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    throw new RulesValidationError('currency must be a 3-letter ISO 4217 code (for example USD)', 'currency');
  }
  return code;
}

function toTimeZone(value: unknown): string {
  if (value === undefined || value === null || String(value).trim() === '') {
    return DEFAULT_TIMEZONE;
  }
  const zone = String(value).trim();
  if (!isValidTimeZone(zone)) {
    throw new RulesValidationError(`timezone must be an IANA timezone such as Asia/Seoul (received: ${zone})`, 'timezone');
  }
  return zone;
}

function toLookbackDays(value: unknown): number {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_LOOKBACK_DAYS;
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 365) {
    throw new RulesValidationError('unbilledLookbackDays must be a whole number between 1 and 365', 'unbilledLookbackDays');
  }
  return num;
}

function toBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  const text = String(value).trim().toLowerCase();
  if (['true', 'yes', '1', 'on'].includes(text)) {
    return true;
  }
  if (['false', 'no', '0', 'off'].includes(text)) {
    return false;
  }
  throw new RulesValidationError('useHeuristics must be true or false', 'useHeuristics');
}

function assertProjectKey(projectKey: unknown): string {
  const key = typeof projectKey === 'string' ? projectKey.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(key)) {
    throw new RulesValidationError('projectKey must look like a Jira project key (for example ACME)', 'projectKey');
  }
  return key;
}

/**
 * A rules patch as it arrives from the UI or from an agent: every field is
 * optional, and scalars may be strings (`'120'`, `'1,000'`, `'false'`) because
 * text fields and JSON both end up here.
 */
export type RulesInput = {
  [K in keyof BillingRules]?: BillingRules[K] | string | null;
};

/**
 * Merge partial input over the defaults (or over existing rules) and validate it.
 *
 * Unknown fields are ignored on purpose: an MCP client may send more than the
 * UI does, and a stale field should not block a save.
 */
export function normalizeRules(input: RulesInput & { projectKey: string }, base?: BillingRules): BillingRules {
  const projectKey = assertProjectKey(input.projectKey);
  const fallback = base ?? defaultRules(projectKey);

  const rules: BillingRules = {
    projectKey,
    currency: toCurrency(input.currency ?? fallback.currency),
    timezone: toTimeZone(input.timezone ?? fallback.timezone),
    billableLabels: toLabelList(input.billableLabels ?? fallback.billableLabels, 'billableLabels'),
    internalLabels: toLabelList(input.internalLabels ?? fallback.internalLabels, 'internalLabels'),
    billableComponents: toTextList(input.billableComponents ?? fallback.billableComponents, 'billableComponents'),
    internalComponents: toTextList(input.internalComponents ?? fallback.internalComponents, 'internalComponents'),
    billableIssueTypes: toTextList(input.billableIssueTypes ?? fallback.billableIssueTypes, 'billableIssueTypes'),
    internalIssueTypes: toTextList(input.internalIssueTypes ?? fallback.internalIssueTypes, 'internalIssueTypes'),
    hourlyRate: toOptionalNumber(input.hourlyRate ?? fallback.hourlyRate, 'hourlyRate'),
    costRate: toOptionalNumber(input.costRate ?? fallback.costRate, 'costRate'),
    budgetHours: toOptionalNumber(input.budgetHours ?? fallback.budgetHours, 'budgetHours'),
    budgetAmount: toOptionalNumber(input.budgetAmount ?? fallback.budgetAmount, 'budgetAmount'),
    unbilledLookbackDays: toLookbackDays(input.unbilledLookbackDays ?? fallback.unbilledLookbackDays),
    useHeuristics: toBoolean(input.useHeuristics, fallback.useHeuristics),
    updatedAt: input.updatedAt ?? fallback.updatedAt,
    updatedBy: input.updatedBy ?? fallback.updatedBy,
  };

  return rules;
}

/** The rule lists actually used for classification, with heuristics folded in. */
/** All classification signals in precedence order, used by `classifyIssue` and by the UI. */
export interface SignalGroup {
  classification: 'billable' | 'internal';
  source: 'rule' | 'heuristic';
  field: 'label' | 'component' | 'issue-type';
  values: string[];
}

/**
 * Signals in the exact order they are evaluated: an explicit "internal" rule
 * always beats anything else, then explicit billable rules, then the heuristics.
 */
export function signalGroups(rules: BillingRules): SignalGroup[] {
  const groups: SignalGroup[] = [
    { classification: 'internal', source: 'rule', field: 'label', values: dedupe(rules.internalLabels) },
    { classification: 'internal', source: 'rule', field: 'component', values: dedupe(rules.internalComponents) },
    { classification: 'internal', source: 'rule', field: 'issue-type', values: dedupe(rules.internalIssueTypes) },
    { classification: 'billable', source: 'rule', field: 'label', values: dedupe(rules.billableLabels) },
    { classification: 'billable', source: 'rule', field: 'component', values: dedupe(rules.billableComponents) },
    { classification: 'billable', source: 'rule', field: 'issue-type', values: dedupe(rules.billableIssueTypes) },
  ];

  if (rules.useHeuristics) {
    groups.push(
      { classification: 'internal', source: 'heuristic', field: 'label', values: [...HEURISTIC_INTERNAL_LABELS] },
      { classification: 'internal', source: 'heuristic', field: 'component', values: [...HEURISTIC_INTERNAL_COMPONENTS] },
      { classification: 'billable', source: 'heuristic', field: 'label', values: [...HEURISTIC_BILLABLE_LABELS] },
      { classification: 'billable', source: 'heuristic', field: 'component', values: [...HEURISTIC_BILLABLE_COMPONENTS] },
    );
  }

  return groups;
}

function dedupe(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

/** True when the project has configured at least one classification signal. */
export function hasCustomClassification(rules: BillingRules): boolean {
  return (
    rules.billableLabels.length > 0 ||
    rules.internalLabels.length > 0 ||
    rules.billableComponents.length > 0 ||
    rules.internalComponents.length > 0 ||
    rules.billableIssueTypes.length > 0 ||
    rules.internalIssueTypes.length > 0
  );
}

/** Compact one-line description of the active rules, used by the MCP tools. */
export function describeRules(rules: BillingRules): string {
  const bits: string[] = [];
  bits.push(`timezone ${rules.timezone}`);
  bits.push(`currency ${rules.currency}`);
  bits.push(rules.hourlyRate === null ? 'no hourly rate' : `${rules.hourlyRate}/h`);
  if (rules.budgetHours !== null) {
    bits.push(`budget ${rules.budgetHours} h`);
  }
  if (rules.budgetAmount !== null) {
    bits.push(`budget ${rules.budgetAmount} ${rules.currency}`);
  }
  if (rules.billableLabels.length) {
    bits.push(`billable labels: ${rules.billableLabels.join(', ')}`);
  }
  if (rules.internalLabels.length) {
    bits.push(`internal labels: ${rules.internalLabels.join(', ')}`);
  }
  if (rules.billableComponents.length) {
    bits.push(`billable components: ${rules.billableComponents.join(', ')}`);
  }
  if (rules.internalComponents.length) {
    bits.push(`internal components: ${rules.internalComponents.join(', ')}`);
  }
  if (rules.billableIssueTypes.length) {
    bits.push(`billable issue types: ${rules.billableIssueTypes.join(', ')}`);
  }
  bits.push(rules.useHeuristics ? 'heuristics on' : 'heuristics off');
  return bits.join(' · ');
}
