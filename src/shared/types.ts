/**
 * Types shared by the Forge backend (resolver + Rovo actions) and the UI Kit
 * frontend.
 *
 * Nothing in this file touches a Forge API, which means the whole calculation
 * layer that consumes these types can be unit tested with plain Node.
 */

/** `YYYY-MM-DD`, always interpreted in the project timezone. */
export type IsoDate = string;

/** ISO 8601 timestamp with an offset, exactly as Jira returns it on a worklog. */
export type IsoDateTime = string;

/** An inclusive date range in the project timezone. */
export interface Period {
  from: IsoDate;
  to: IsoDate;
}

/**
 * How a piece of work is treated for billing.
 *
 * - `billable`     — work the customer pays for.
 * - `internal`     — overhead, R&D, admin, leave: logged but never invoiced.
 * - `unclassified` — no rule matched. Shown as "needs review" instead of being
 *                    silently folded into either bucket.
 */
export type Classification = 'billable' | 'internal' | 'unclassified';

/** Where a classification came from, so the UI can explain itself. */
export type ClassificationSource = 'rule' | 'heuristic' | 'none';

export type MatchField = 'label' | 'component' | 'issue-type' | 'none';

export interface ClassificationResult {
  classification: Classification;
  matchedBy: MatchField;
  /** The concrete label / component / issue type that decided it. */
  match: string | null;
  source: ClassificationSource;
}

/**
 * Per-project billing configuration, persisted in Forge KVS.
 *
 * Every list is compared case-insensitively. Money fields are `null` when the
 * project has not configured them, which lets the UI distinguish "free/zero"
 * from "not set yet".
 */
export interface BillingRules {
  projectKey: string;
  /** ISO 4217 code used for display only; Closebook does no FX conversion. */
  currency: string;
  /** IANA timezone used to cut periods and to bucket worklogs into days. */
  timezone: string;
  billableLabels: string[];
  internalLabels: string[];
  billableComponents: string[];
  internalComponents: string[];
  billableIssueTypes: string[];
  internalIssueTypes: string[];
  /** Charged per billable hour. */
  hourlyRate: number | null;
  /** Fully loaded internal cost per logged hour, used for margin. */
  costRate: number | null;
  /** Contracted hour budget for the period. */
  budgetHours: number | null;
  /** Fixed-fee / not-to-exceed amount for the period. */
  budgetAmount: number | null;
  /** How far back "unbilled work" looks when no period is given. */
  unbilledLookbackDays: number;
  /** Apply the built-in label/component heuristics on top of the project rules. */
  useHeuristics: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** The slice of a Jira issue Closebook needs. */
export interface IssueMeta {
  key: string;
  id: string;
  summary: string;
  issueType: string;
  status: string;
  labels: string[];
  components: string[];
  assigneeAccountId: string | null;
  assigneeName: string | null;
  originalEstimateSeconds: number | null;
}

/** A Jira worklog, flattened. */
export interface Worklog {
  id: string;
  issueKey: string;
  authorAccountId: string;
  authorName: string;
  /** ISO 8601 with offset, e.g. `2026-12-03T09:30:00.000+0900`. */
  started: IsoDateTime;
  seconds: number;
}

/** An issue rolled up for one period. */
export interface IssueSummary {
  key: string;
  summary: string;
  issueType: string;
  status: string;
  labels: string[];
  components: string[];
  assigneeAccountId: string | null;
  assigneeName: string | null;
  hours: number;
  billableHours: number;
  internalHours: number;
  classification: Classification;
  matchedBy: MatchField;
  match: string | null;
  source: ClassificationSource;
  /** `billableHours * hourlyRate`, or `null` when no rate is configured. */
  revenue: number | null;
  estimateHours: number | null;
  /** True when this issue is recorded in the "billed" ledger. */
  billed: boolean;
  worklogCount: number;
}

export interface AssigneeSummary {
  accountId: string;
  name: string;
  hours: number;
  billableHours: number;
  internalHours: number;
  unclassifiedHours: number;
  revenue: number | null;
  issueCount: number;
}

export interface DailySummary {
  date: IsoDate;
  billableHours: number;
  internalHours: number;
  unclassifiedHours: number;
}

export interface UnbilledIssue {
  key: string;
  summary: string;
  assigneeName: string | null;
  billableHours: number;
  revenue: number | null;
  classification: Classification;
  matchedBy: MatchField;
  match: string | null;
  source: ClassificationSource;
  lastWorked: IsoDate;
}

export type AlertLevel = 'info' | 'warning' | 'critical';

export interface Alert {
  code: string;
  level: AlertLevel;
  message: string;
}

export type BudgetHealth = 'unknown' | 'ok' | 'at-risk' | 'over';

export interface BudgetStatus {
  budgetHours: number | null;
  billableBurnPct: number | null;
  totalBurnPct: number | null;
  remainingHours: number | null;
  /** Linear pace projection to the end of the period, or `null` when the period is already over. */
  projectedHours: number | null;
  projectedBurnPct: number | null;
  budgetAmount: number | null;
  amountBurnPct: number | null;
  status: BudgetHealth;
}

export interface BillingSummary {
  projectKey: string;
  period: Period;
  timezone: string;
  currency: string;
  asOf: IsoDate;
  periodDays: number;
  elapsedDays: number;
  totals: {
    loggedHours: number;
    billableHours: number;
    internalHours: number;
    unclassifiedHours: number;
    /** billableHours / loggedHours, 0 when nothing is logged. */
    billableShare: number;
    issueCount: number;
    contributorCount: number;
    worklogCount: number;
  };
  revenue: {
    hourlyRate: number | null;
    billableAmount: number | null;
    cost: number | null;
    margin: number | null;
    marginPct: number | null;
    unbilledAmount: number | null;
  };
  budget: BudgetStatus;
  assignees: AssigneeSummary[];
  daily: DailySummary[];
  issues: IssueSummary[];
  unbilled: UnbilledIssue[];
  alerts: Alert[];
  classificationSources: { rule: number; heuristic: number; none: number };
}

/** Daily / per-assignee rollups that the MCP tools return as text. */
export interface BilledIssueRecord {
  issueKey: string;
  billedAt: string;
  period: Period;
  billableHours: number;
  note: string | null;
}
