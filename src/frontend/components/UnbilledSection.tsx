import { Box, Button, DynamicTable, Heading, Inline, Stack, Text } from '@forge/react';
import type { BillingSummary } from '../../shared/types';
import { formatHours, formatMoney, pluralize } from '../../shared/format';

export interface UnbilledSectionProps {
  summary: BillingSummary;
  busy: boolean;
  onMarkBilled: (issueKeys: string[]) => void;
}

/**
 * "What have we not invoiced yet?" — the question that actually loses money when
 * it goes unanswered, so it gets its own screen and a one-click action.
 */
export function UnbilledSection({ summary, busy, onMarkBilled }: UnbilledSectionProps) {
  const hours = summary.unbilled.reduce((sum, issue) => sum + issue.billableHours, 0);
  const money = (value: number | null) => formatMoney(value, summary.currency);

  const head = {
    cells: [
      { key: 'issue', content: 'Issue', isSortable: true },
      { key: 'summary', content: 'Summary', shouldTruncate: true },
      { key: 'hours', content: 'Billable hours', isSortable: true },
      { key: 'value', content: 'Value', isSortable: true },
      { key: 'last', content: 'Last worked', isSortable: true },
      { key: 'action', content: '' },
    ],
  };

  const rows = summary.unbilled.map((issue) => ({
    key: issue.key,
    cells: [
      { key: `${issue.key}-key`, content: <Text weight="medium">{issue.key}</Text> },
      { key: `${issue.key}-summary`, content: issue.summary },
      { key: `${issue.key}-hours`, content: formatHours(issue.billableHours) },
      { key: `${issue.key}-value`, content: money(issue.revenue) },
      { key: `${issue.key}-last`, content: issue.lastWorked },
      {
        key: `${issue.key}-action`,
        content: (
          <Button appearance="subtle" spacing="compact" isDisabled={busy} onClick={() => onMarkBilled([issue.key])}>
            Mark billed
          </Button>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      <Inline space="space.150" alignBlock="center" spread="space-between">
        <Stack space="space.050">
          <Heading as="h3" size="small">
            Unbilled work
          </Heading>
          <Text color="color.text.subtle">
            {summary.unbilled.length === 0
              ? 'Every billable issue in this period is marked as billed.'
              : `${pluralize(summary.unbilled.length, 'issue')} · ${formatHours(hours)} of billable work · ${money(summary.revenue.unbilledAmount)} at the configured rate`}
          </Text>
        </Stack>
        {summary.unbilled.length > 1 ? (
          <Button
            appearance="primary"
            isDisabled={busy}
            onClick={() => onMarkBilled(summary.unbilled.map((issue) => issue.key))}
          >
            Mark all as billed
          </Button>
        ) : null}
      </Inline>

      <DynamicTable
        head={head as never}
        rows={rows as never}
        rowsPerPage={10}
        isLoading={busy}
        emptyView={<Text>Nothing waiting to be billed.</Text>}
        label="Billable issues that have not been marked as billed"
      />

      <Box
        padding="space.150"
        xcss={{ backgroundColor: 'color.background.neutral', borderRadius: 'border.radius.100' }}
      >
        <Text size="small" color="color.text.subtle">
          Marking work as billed only records it in Closebook&apos;s own ledger — no Jira issue, label or comment is changed.
          Reopen an issue from the billing rules screen if it was marked by mistake.
        </Text>
      </Box>
    </Stack>
  );
}
