import {
  BarChart,
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import type { BillingSummary, IssueSummary } from '../../shared/types';
import { formatHours, formatMoney, formatPct, pluralize } from '../../shared/format';
import { StatCard } from './StatCard';
import { budgetTone, classificationHint, progressValue, unbilledTone, weeklyBuckets } from '../presentation';

export interface OverviewSectionProps {
  summary: BillingSummary;
  busy: boolean;
  onMarkBilled: (issueKeys: string[]) => void;
}

function classificationLozenge(issue: IssueSummary) {
  if (issue.classification === 'billable') {
    return <Lozenge appearance={issue.source === 'rule' ? 'success' : 'moved'}>{issue.source === 'rule' ? 'Billable' : 'Billable?'}</Lozenge>;
  }
  if (issue.classification === 'internal') {
    return <Lozenge appearance="default">Internal</Lozenge>;
  }
  return <Lozenge appearance="warning">Needs review</Lozenge>;
}

function reasonText(issue: IssueSummary): string {
  if (issue.matchedBy === 'none' || !issue.match) {
    return 'no rule matched';
  }
  const field = issue.matchedBy === 'issue-type' ? 'type' : issue.matchedBy;
  return `${field} ${issue.match}${issue.source === 'heuristic' ? ' (guess)' : ''}`;
}

/**
 * The month-end overview: the four questions a studio owner asks on the last
 * Friday of the month — how much did we work, how much is billable, how much
 * budget is left, and what is not invoiced yet.
 */
export function OverviewSection({ summary, busy, onMarkBilled }: OverviewSectionProps) {
  const money = (value: number | null) => formatMoney(value, summary.currency);
  const budget = summary.budget;
  const chartData = weeklyBuckets(summary.daily);

  const head = {
    cells: [
      { key: 'issue', content: 'Issue', isSortable: true },
      { key: 'summary', content: 'Summary', isSortable: true, shouldTruncate: true },
      { key: 'owner', content: 'Owner', isSortable: true },
      { key: 'class', content: 'Billing' },
      { key: 'hours', content: 'Hours', isSortable: true },
      { key: 'value', content: 'Value', isSortable: true },
      { key: 'action', content: '' },
    ],
  };

  const rows = summary.issues.map((issue) => ({
    key: issue.key,
    cells: [
      { key: `${issue.key}-key`, content: <Text weight="medium">{issue.key}</Text> },
      { key: `${issue.key}-summary`, content: issue.summary },
      { key: `${issue.key}-owner`, content: issue.assigneeName ?? '—' },
      {
        key: `${issue.key}-class`,
        content: (
          <Stack space="space.025">
            {classificationLozenge(issue)}
            <Text size="small" color="color.text.subtle">
              {reasonText(issue)}
            </Text>
          </Stack>
        ),
      },
      { key: `${issue.key}-hours`, content: formatHours(issue.hours) },
      { key: `${issue.key}-value`, content: money(issue.revenue) },
      {
        key: `${issue.key}-action`,
        content:
          issue.billableHours > 0 && !issue.billed ? (
            <Button appearance="subtle" spacing="compact" isDisabled={busy} onClick={() => onMarkBilled([issue.key])}>
              Mark billed
            </Button>
          ) : issue.billed ? (
            <Text size="small" color="color.text.subtle">
              Billed
            </Text>
          ) : null,
      },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline space="space.150" shouldWrap>
        <StatCard
          label="Logged"
          value={formatHours(summary.totals.loggedHours)}
          hint={`${pluralize(summary.totals.issueCount, 'issue')} · ${pluralize(summary.totals.contributorCount, 'person', 'people')}`}
        />
        <StatCard
          label="Billable"
          value={formatHours(summary.totals.billableHours)}
          hint={`${formatPct(summary.totals.billableShare * 100)} of logged time · ${classificationHint(summary)}`}
          emphasis={summary.totals.unclassifiedHours > 0 ? 'warning' : 'good'}
        />
        <StatCard
          label="Not invoiced yet"
          value={formatHours(summary.unbilled.reduce((sum, issue) => sum + issue.billableHours, 0))}
          hint={
            summary.unbilled.length === 0
              ? 'Everything billable is marked as billed'
              : `${pluralize(summary.unbilled.length, 'issue')} · ${money(summary.revenue.unbilledAmount)}`
          }
          emphasis={unbilledTone(summary) === 'good' ? 'good' : 'warning'}
        />
        <StatCard
          label={budget.budgetHours === null ? 'Billable value' : `Budget used (${formatHours(budget.budgetHours)})`}
          value={budget.budgetHours === null ? money(summary.revenue.billableAmount) : formatPct(budget.billableBurnPct)}
          hint={
            budget.budgetHours === null
              ? summary.revenue.hourlyRate === null
                ? 'Set an hourly rate to see value'
                : `${money(summary.revenue.billableAmount)} this period`
              : `${formatHours(budget.remainingHours)} left${budget.projectedBurnPct !== null ? ` · projected ${formatPct(budget.projectedBurnPct)}` : ''}`
          }
          emphasis={budgetTone(summary) === 'neutral' ? 'neutral' : budgetTone(summary)}
        />
        <StatCard
          label="Margin"
          value={money(summary.revenue.margin)}
          hint={
            summary.revenue.margin === null
              ? 'Set a rate and a cost rate to see margin'
              : `${formatPct(summary.revenue.marginPct)} on ${money(summary.revenue.billableAmount)} billable`
          }
          emphasis={summary.revenue.margin !== null && summary.revenue.margin < 0 ? 'critical' : 'neutral'}
        />
      </Inline>

      {budget.budgetHours !== null ? (
        <Box
          padding="space.200"
          xcss={{
            borderWidth: 'border.width',
            borderStyle: 'solid',
            borderColor: 'color.border',
            borderRadius: 'border.radius.200',
          }}
        >
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center" spread="space-between">
              <Heading as="h3" size="small">
                Budget burn
              </Heading>
              <Text size="small" color="color.text.subtle">
                {formatHours(summary.totals.billableHours)} of {formatHours(budget.budgetHours)} billable · status {budget.status}
              </Text>
            </Inline>
            <ProgressBar value={progressValue(budget.billableBurnPct)} ariaLabel="Budget burn" />
            <Text size="small" color="color.text.subtle">
              Internal work adds {formatHours(summary.totals.internalHours)} on top ({formatPct(budget.totalBurnPct)} of the same
              budget if it were charged).
            </Text>
          </Stack>
        </Box>
      ) : null}

      {summary.alerts.length > 0 ? (
        <Stack space="space.100">
          {summary.alerts.map((alert) => (
            <SectionMessage
              key={alert.code}
              appearance={alert.level === 'critical' ? 'error' : alert.level === 'warning' ? 'warning' : 'information'}
              title={alert.code.replace(/-/g, ' ')}
            >
              <Text>{alert.message}</Text>
            </SectionMessage>
          ))}
        </Stack>
      ) : null}

      {chartData.length > 0 ? (
        <Box
          padding="space.200"
          xcss={{
            borderWidth: 'border.width',
            borderStyle: 'solid',
            borderColor: 'color.border',
            borderRadius: 'border.radius.200',
          }}
        >
          <BarChart
            data={chartData}
            xAccessor="week"
            yAccessor="hours"
            colorAccessor="kind"
            title="Hours by week"
            subtitle="Billable, internal and unclassified time side by side"
            height={240}
          />
        </Box>
      ) : null}

      <Stack space="space.100">
        <Heading as="h3" size="small">
          Issues in this period
        </Heading>
        <DynamicTable
          head={head as never}
          rows={rows as never}
          rowsPerPage={10}
          isLoading={busy}
          emptyView={<Text>No worklogs in this period.</Text>}
          label="Issues with logged time in the selected period"
        />
      </Stack>
    </Stack>
  );
}
