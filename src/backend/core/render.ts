/**
 * Rendering: every human- or agent-facing string Closebook produces.
 *
 * These are deterministic templates on purpose. No LLM generates a number here:
 * the agent (Rovo, Claude, ChatGPT) decides what to say around the figures, but
 * the figures themselves always come from `aggregate.ts`.
 */

import type { BillingRules, BillingSummary, IssueSummary, UnbilledIssue } from '../../shared/types';
import { formatHours, formatMoney, formatPct, escapeTableCell, pluralize } from '../../shared/format';
import { describeRules } from './rules';
import { periodMonthLabel } from './dates';

const MAX_TABLE_ROWS = 12;

function issueReason(issue: Pick<IssueSummary, 'matchedBy' | 'match' | 'source'>): string {
  if (issue.matchedBy === 'none' || !issue.match) {
    return 'no rule matched — needs review';
  }
  const field = issue.matchedBy === 'issue-type' ? 'issue type' : issue.matchedBy;
  const guess = issue.source === 'heuristic' ? ' (heuristic)' : '';
  return `${field}: ${issue.match}${guess}`;
}

function bulletList(lines: string[]): string {
  return lines.map((line) => `- ${line}`).join('\n');
}

/* ------------------------------------------------------------------ */
/* Tool output: get_billing_summary                                    */
/* ------------------------------------------------------------------ */

export function renderSummaryText(summary: BillingSummary, rules?: BillingRules): string {
  const t = summary.totals;
  const money = (value: number | null) => formatMoney(value, summary.currency);
  const lines: string[] = [];

  lines.push(`Closebook billing summary — ${summary.projectKey}`);
  lines.push(`Period: ${summary.period.from} → ${summary.period.to} (${summary.timezone}, as of ${summary.asOf})`);
  lines.push('');

  lines.push('Totals');
  lines.push(
    `- Logged: ${formatHours(t.loggedHours)} across ${pluralize(t.issueCount, 'issue')} and ${pluralize(t.contributorCount, 'person', 'people')}`,
  );
  lines.push(
    `- Billable: ${formatHours(t.billableHours)} (${formatPct(t.billableShare * 100)}) · Internal: ${formatHours(t.internalHours)} · Unclassified: ${formatHours(t.unclassifiedHours)}`,
  );
  lines.push('');

  lines.push('Money');
  if (summary.revenue.hourlyRate === null) {
    lines.push('- No hourly rate configured, so revenue and margin are not calculated.');
  } else {
    lines.push(`- Rate: ${money(summary.revenue.hourlyRate)}/h · Billable value: ${money(summary.revenue.billableAmount)}`);
    if (summary.revenue.cost === null) {
      lines.push('- No cost rate configured, so margin is not calculated.');
    } else {
      lines.push(
        `- Cost: ${money(summary.revenue.cost)} · Margin: ${money(summary.revenue.margin)} (${formatPct(summary.revenue.marginPct)})`,
      );
    }
    if (summary.unbilled.length > 0) {
      lines.push(
        `- Not invoiced yet: ${formatHours(summary.unbilled.reduce((sum, item) => sum + item.billableHours, 0))} ≈ ${money(summary.revenue.unbilledAmount)}`,
      );
    }
  }
  lines.push('');

  lines.push('Budget');
  const b = summary.budget;
  if (b.status === 'unknown') {
    lines.push('- No budget configured for this project.');
  } else {
    if (b.budgetHours !== null) {
      lines.push(
        `- Hours: ${formatHours(summary.totals.billableHours)} of ${formatHours(b.budgetHours)} (${formatPct(b.billableBurnPct)}) · ${formatHours(b.remainingHours)} remaining`,
      );
      if (b.projectedBurnPct !== null) {
        lines.push(`- Projected at period end: ${formatHours(b.projectedHours)} (${formatPct(b.projectedBurnPct)} of budget)`);
      }
    }
    if (b.budgetAmount !== null) {
      lines.push(`- Amount: ${money(summary.revenue.billableAmount)} of ${money(b.budgetAmount)} (${formatPct(b.amountBurnPct)})`);
    }
    lines.push(`- Status: ${b.status}`);
  }
  lines.push('');

  if (summary.issues.length > 0) {
    lines.push('Issues by hours');
    for (const issue of summary.issues.slice(0, MAX_TABLE_ROWS)) {
      lines.push(
        `- ${issue.key} — ${issue.summary} — ${formatHours(issue.hours)} (${formatHours(issue.billableHours)} billable, ${issue.classification}; ${issueReason(issue)})${issue.billed ? ' [billed]' : ''}`,
      );
    }
    if (summary.issues.length > MAX_TABLE_ROWS) {
      lines.push(`- … and ${summary.issues.length - MAX_TABLE_ROWS} more issues`);
    }
    lines.push('');
  }

  if (summary.assignees.length > 0) {
    lines.push('People');
    for (const person of summary.assignees) {
      lines.push(
        `- ${person.name}: ${formatHours(person.hours)} (${formatHours(person.billableHours)} billable, ${pluralize(person.issueCount, 'issue')})`,
      );
    }
    lines.push('');
  }

  if (summary.alerts.length > 0) {
    lines.push('Alerts');
    lines.push(bulletList(summary.alerts.map((alert) => `[${alert.level}] ${alert.message}`)));
    lines.push('');
  }

  if (rules) {
    lines.push(`Rules in effect: ${describeRules(rules)}`);
  }

  return lines.join('\n').trim();
}

/* ------------------------------------------------------------------ */
/* Tool output: list_unbilled_work                                     */
/* ------------------------------------------------------------------ */

export function renderUnbilledText(summary: BillingSummary): string {
  const lines: string[] = [];
  lines.push(`Unbilled billable work — ${summary.projectKey}`);
  lines.push(`Lookback period: ${summary.period.from} → ${summary.period.to} (${summary.timezone})`);
  lines.push('');

  if (summary.unbilled.length === 0) {
    lines.push('Nothing is waiting to be billed: every billable issue with logged time is marked as billed.');
    return lines.join('\n');
  }

  const hours = summary.unbilled.reduce((sum, item) => sum + item.billableHours, 0);
  lines.push(
    `${pluralize(summary.unbilled.length, 'issue')} with ${formatHours(Number(hours.toFixed(2)))} of billable work ${
      summary.unbilled.length === 1 ? 'has' : 'have'
    } not been marked as billed:`,
  );
  lines.push('');
  for (const item of summary.unbilled) {
    const value = summary.revenue.hourlyRate === null ? '' : ` ≈ ${formatMoney(item.revenue, summary.currency)}`;
    lines.push(
      `- ${item.key} — ${item.summary} — ${formatHours(item.billableHours)}${value} — last worked ${item.lastWorked} — ${issueReason(item)}`,
    );
  }
  lines.push('');
  if (summary.revenue.unbilledAmount !== null) {
    lines.push(`Potential unbilled value: ${formatMoney(summary.revenue.unbilledAmount, summary.currency)}`);
  }
  lines.push('Mark issues as billed from the Closebook project page once they are on an invoice.');
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Tool output: explain_budget_variance                                */
/* ------------------------------------------------------------------ */

export function renderVarianceText(summary: BillingSummary): string {
  const b = summary.budget;
  const lines: string[] = [];
  lines.push(`Budget variance — ${summary.projectKey}`);
  lines.push(`Period: ${summary.period.from} → ${summary.period.to} (${summary.timezone}, as of ${summary.asOf})`);
  lines.push('');

  if (b.status === 'unknown') {
    lines.push('No budget is configured for this project, so there is no variance to explain.');
    lines.push('Set a budget in hours (and optionally an amount) in the Closebook rules to track burn.');
    return lines.join('\n');
  }

  if (b.budgetHours !== null) {
    const over = summary.totals.billableHours - b.budgetHours;
    lines.push(
      `Hours: ${formatHours(summary.totals.billableHours)} billable against a ${formatHours(b.budgetHours)} budget (${formatPct(b.billableBurnPct)}) — ${
        over > 0 ? `${formatHours(over)} over` : `${formatHours(Math.abs(over))} under`
      }.`,
    );
  }
  if (b.budgetAmount !== null) {
    const overAmount =
      summary.revenue.billableAmount === null ? null : Number((summary.revenue.billableAmount - b.budgetAmount).toFixed(2));
    lines.push(
      `Amount: ${formatMoney(summary.revenue.billableAmount, summary.currency)} of ${formatMoney(b.budgetAmount, summary.currency)} (${formatPct(b.amountBurnPct)}) — ${
        overAmount !== null && overAmount > 0
          ? `${formatMoney(overAmount, summary.currency)} over`
          : overAmount !== null
            ? `${formatMoney(Math.abs(overAmount), summary.currency)} under`
            : 'not calculable without a rate'
      }.`,
    );
  }
  if (b.projectedBurnPct !== null) {
    lines.push(`Projected at period end: ${formatHours(b.projectedHours)} (${formatPct(b.projectedBurnPct)} of budget).`);
  }
  lines.push(`Status: ${b.status}`);
  lines.push('');

  const drivers = summary.issues.filter((issue) => issue.billableHours > 0).slice(0, 8);
  if (drivers.length > 0) {
    lines.push('Largest billable consumers');
    drivers.forEach((issue, index) => {
      const share =
        summary.totals.billableHours > 0 ? ` (${formatPct((issue.billableHours / summary.totals.billableHours) * 100, 0)} of billable time)` : '';
      lines.push(`${index + 1}. ${issue.key} — ${issue.summary} — ${formatHours(issue.billableHours)}${share} — ${issueReason(issue)}`);
    });
    lines.push('');
  }

  if (summary.totals.internalHours > 0) {
    const share = summary.totals.loggedHours > 0 ? (summary.totals.internalHours / summary.totals.loggedHours) * 100 : 0;
    lines.push(
      `Internal work absorbed ${formatHours(summary.totals.internalHours)} (${formatPct(share)} of logged time). It does not consume the customer budget, but it does consume capacity and margin.`,
    );
  }
  if (summary.totals.unclassifiedHours > 0) {
    lines.push(
      `Unclassified work: ${formatHours(summary.totals.unclassifiedHours)} on ${pluralize(summary.classificationSources.none, 'issue')} — these hours are excluded from both the budget and the invoice until a rule is set.`,
    );
  }
  if (b.budgetHours !== null && summary.totals.billableHours > b.budgetHours) {
    lines.push('The budget was exceeded inside the period, so the variance is not a projection artefact.');
  }

  return lines.join('\n').trim();
}

/* ------------------------------------------------------------------ */
/* Client update draft                                                 */
/* ------------------------------------------------------------------ */

export interface ClientUpdateOptions {
  projectName?: string | null;
  clientName?: string | null;
  authorName?: string | null;
  maxRows?: number;
}

export function buildClientUpdate(summary: BillingSummary, options: ClientUpdateOptions = {}): string {
  const projectName = options.projectName?.trim() || summary.projectKey;
  const clientName = options.clientName?.trim() || 'there';
  const maxRows = options.maxRows ?? MAX_TABLE_ROWS;
  const money = (value: number | null) => formatMoney(value, summary.currency);
  const lines: string[] = [];

  lines.push(`# ${projectName} — billing update for ${periodMonthLabel(summary.period)}`);
  lines.push('');
  lines.push(`**Period:** ${summary.period.from} → ${summary.period.to}  `);
  lines.push(`**Prepared:** ${summary.asOf}`);
  lines.push('');
  lines.push(`Hi ${clientName},`);
  lines.push('');
  if (summary.totals.worklogCount === 0) {
    lines.push('No work was logged against this project in the period, so there is nothing to invoice.');
    return lines.join('\n');
  }
  lines.push(
    `Here is the summary of the work we did in ${periodMonthLabel(summary.period)}. We tracked ${formatHours(summary.totals.loggedHours)} on the project, of which ${formatHours(summary.totals.billableHours)} is billable.`,
  );
  lines.push('');

  const delivered = summary.issues.filter((issue) => issue.billableHours > 0);
  if (delivered.length > 0) {
    lines.push('## Work completed');
    lines.push('');
    lines.push('| Issue | Summary | Owner | Hours |');
    lines.push('| --- | --- | --- | --- |');
    for (const issue of delivered.slice(0, maxRows)) {
      lines.push(
        `| ${escapeTableCell(issue.key)} | ${escapeTableCell(issue.summary)} | ${escapeTableCell(issue.assigneeName ?? 'Unassigned')} | ${issue.billableHours.toFixed(1)} |`,
      );
    }
    if (delivered.length > maxRows) {
      lines.push(`| … | and ${delivered.length - maxRows} more issues | | |`);
    }
    lines.push('');
  }

  const people = summary.assignees.filter((person) => person.billableHours > 0);
  if (people.length > 1) {
    lines.push('## Effort by person');
    lines.push('');
    for (const person of people) {
      lines.push(`- **${person.name}** — ${formatHours(person.billableHours)}`);
    }
    lines.push('');
  }

  lines.push('## Budget');
  lines.push('');
  if (summary.budget.budgetHours !== null) {
    lines.push(
      `- ${formatHours(summary.totals.billableHours)} of ${formatHours(summary.budget.budgetHours)} used (${formatPct(summary.budget.billableBurnPct)}), ${formatHours(summary.budget.remainingHours)} left in the budget.`,
    );
  } else {
    lines.push(`- ${formatHours(summary.totals.billableHours)} of billable work recorded this period.`);
  }
  if (summary.revenue.billableAmount !== null) {
    lines.push(`- Value of billable work this period: ${money(summary.revenue.billableAmount)}.`);
  }
  if (summary.budget.status === 'over') {
    lines.push('- Note: the agreed budget for this period has been exceeded; we will follow up separately on scope.');
  }
  lines.push('');

  const internalNote = summary.totals.internalHours > 0;
  const unclassifiedNote = summary.totals.unclassifiedHours > 0;
  if (internalNote || unclassifiedNote) {
    lines.push('## Notes');
    lines.push('');
    if (internalNote) {
      lines.push(
        `- ${formatHours(summary.totals.internalHours)} were spent on internal coordination, tooling and research. Those hours are not billed.`,
      );
    }
    if (unclassifiedNote) {
      lines.push(
        `- ${formatHours(summary.totals.unclassifiedHours)} are still being reviewed for billability and are not included above.`,
      );
    }
    lines.push('');
  }

  lines.push('Please let me know if anything looks missing or off, and we will correct it before invoicing.');
  lines.push('');
  lines.push(options.authorName ? `Thanks,\n${options.authorName}` : 'Thanks,');

  return lines.join('\n').trim();
}

export type { UnbilledIssue };
