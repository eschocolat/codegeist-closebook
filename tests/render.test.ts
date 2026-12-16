import { describe, expect, it } from 'vitest';
import { buildClientUpdate, renderSummaryText, renderUnbilledText, renderVarianceText } from '../src/backend/core/render';
import { standardSummary, makeRules } from './fixtures';

describe('client update draft', () => {
  it('summarises delivered work per issue with hours', () => {
    const text = buildClientUpdate(standardSummary(), { projectName: 'Acme Renewal' });
    expect(text).toContain('# Acme Renewal — billing update for December 2026');
    expect(text).toContain('| ACME-1 | Checkout rework | Dana | 9.5 |');
    expect(text).toContain('We tracked 13 h on the project, of which 9.5 h is billable.');
    expect(text).toContain('## Effort by person');
    expect(text).toContain('- **Min** — 3.5 h');
    expect(text).toContain('- 9.5 h of 20 h used (47.5%), 10.5 h left in the budget.');
    expect(text).toContain('Value of billable work this period: $950.00.');
    expect(text).toContain('Thanks,');
  });

  it('greets the client contact when one is given', () => {
    const text = buildClientUpdate(standardSummary(), { clientName: 'Dana', authorName: 'Jihoon' });
    expect(text).toContain('Hi Dana,');
    expect(text).toContain('Thanks,\nJihoon');
  });

  it('does not include internal work as delivered work', () => {
    const text = buildClientUpdate(standardSummary());
    expect(text).not.toContain('Internal tooling');
    expect(text).toContain('2 h were spent on internal coordination');
  });

  it('says so when nothing was logged', () => {
    const summary = standardSummary();
    const empty = { ...summary, totals: { ...summary.totals, worklogCount: 0 } };
    expect(buildClientUpdate(empty)).toContain('there is nothing to invoice');
  });
});

describe('billing summary text', () => {
  it('states totals, money, budget and alerts', () => {
    const summary = standardSummary();
    const text = renderSummaryText(summary, makeRules());
    expect(text).toContain('Closebook billing summary — ACME');
    expect(text).toContain('Period: 2026-12-01 → 2026-12-31 (Asia/Seoul, as of 2026-12-10)');
    expect(text).toContain('Billable: 9.5 h (73.1%)');
    expect(text).toContain('Margin: $430.00 (45.3%)');
    expect(text).toContain('Projected at period end: 29.4 h');
    expect(text).toContain('Status: at-risk');
    expect(text).toContain('[warning]');
  });

  it('explains why revenue is missing instead of printing zero', () => {
    const summary = standardSummary({ rules: { hourlyRate: null } });
    expect(renderSummaryText(summary)).toContain('No hourly rate configured');
  });
});

describe('unbilled work text', () => {
  it('lists each unbilled issue with value and reason', () => {
    const text = renderUnbilledText(standardSummary());
    expect(text).toContain('1 issue with 9.5 h of billable work has not been marked as billed');
    expect(text).toContain('- ACME-1 — Checkout rework — 9.5 h ≈ $950.00 — last worked 2026-12-03 — label: billable');
    expect(text).toContain('Potential unbilled value: $950.00');
  });

  it('celebrates an empty backlog', () => {
    const text = renderUnbilledText(standardSummary({ billedIssueKeys: ['ACME-1'] }));
    expect(text).toContain('Nothing is waiting to be billed');
  });
});

describe('budget variance text', () => {
  it('describes an overrun and its drivers', () => {
    const text = renderVarianceText(standardSummary({ rules: { budgetHours: 8 } }));
    expect(text).toContain('9.5 h billable against a 8 h budget (118.8%) — 1.5 h over');
    expect(text).toContain('Largest billable consumers');
    expect(text).toContain('1. ACME-1 — Checkout rework — 9.5 h (100% of billable time)');
    expect(text).toContain('Internal work absorbed 2 h (15.4% of logged time)');
    expect(text).toContain('Unclassified work: 1.5 h on 1 issue');
    expect(text).toContain('The budget was exceeded inside the period');
  });

  it('says there is nothing to explain without a budget', () => {
    const text = renderVarianceText(standardSummary({ rules: { budgetHours: null } }));
    expect(text).toContain('No budget is configured');
  });
});
