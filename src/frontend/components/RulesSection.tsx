import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Heading,
  HelperMessage,
  Inline,
  Label,
  SectionMessage,
  Stack,
  Text,
  Textfield,
  Toggle,
} from '@forge/react';
import type { BillingRules } from '../../shared/types';
import type { RulesPatch } from '../api';

export interface RulesSectionProps {
  rules: BillingRules;
  busy: boolean;
  savedAt: string | null;
  onSave: (rules: RulesPatch) => void;
  onReopen: (issueKeys: string[]) => void;
}

interface FormState {
  currency: string;
  timezone: string;
  hourlyRate: string;
  costRate: string;
  budgetHours: string;
  budgetAmount: string;
  billableLabels: string;
  internalLabels: string;
  billableComponents: string;
  internalComponents: string;
  billableIssueTypes: string;
  unbilledLookbackDays: string;
  useHeuristics: boolean;
}

function toForm(rules: BillingRules): FormState {
  const num = (value: number | null) => (value === null ? '' : String(value));
  return {
    currency: rules.currency,
    timezone: rules.timezone,
    hourlyRate: num(rules.hourlyRate),
    costRate: num(rules.costRate),
    budgetHours: num(rules.budgetHours),
    budgetAmount: num(rules.budgetAmount),
    billableLabels: rules.billableLabels.join(', '),
    internalLabels: rules.internalLabels.join(', '),
    billableComponents: rules.billableComponents.join(', '),
    internalComponents: rules.internalComponents.join(', '),
    billableIssueTypes: rules.billableIssueTypes.join(', '),
    unbilledLookbackDays: String(rules.unbilledLookbackDays),
    useHeuristics: rules.useHeuristics,
  };
}

function toPayload(form: FormState): RulesPatch {
  const num = (value: string) => (value.trim() === '' ? null : value.trim());
  return {
    currency: form.currency,
    timezone: form.timezone,
    hourlyRate: num(form.hourlyRate),
    costRate: num(form.costRate),
    budgetHours: num(form.budgetHours),
    budgetAmount: num(form.budgetAmount),
    billableLabels: form.billableLabels,
    internalLabels: form.internalLabels,
    billableComponents: form.billableComponents,
    internalComponents: form.internalComponents,
    billableIssueTypes: form.billableIssueTypes,
    unbilledLookbackDays: form.unbilledLookbackDays,
    useHeuristics: form.useHeuristics,
  };
}

/**
 * Rules are the difference between a guess and an invoice. Every field explains
 * what it changes, and the panel never hides the heuristics switch: a team that
 * wants exact billing can turn guesses off entirely.
 */
export function RulesSection({ rules, busy, savedAt, onSave, onReopen }: RulesSectionProps) {
  const [form, setForm] = useState<FormState>(() => toForm(rules));
  const [reopenKeys, setReopenKeys] = useState('');

  useEffect(() => {
    setForm(toForm(rules));
  }, [rules]);

  const set = (key: keyof FormState) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Heading as="h3" size="small">
          Billing rules for {rules.projectKey}
        </Heading>
        <Text color="color.text.subtle">
          Labels and components are compared as whole values, case-insensitively. An explicit internal rule always wins over a
          billable one, so a shared issue cannot be billed twice.
        </Text>
      </Stack>

      {savedAt ? (
        <SectionMessage appearance="success" title="Rules saved">
          <Text>The next summary uses the new rules immediately.</Text>
        </SectionMessage>
      ) : null}

      <Inline space="space.200" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="closebook-currency">Currency</Label>
          <Textfield id="closebook-currency" value={form.currency} onChange={(event) => set('currency')(String(event.target.value ?? ''))} />
          <HelperMessage>ISO code, used for display only — no FX conversion.</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-timezone">Timezone</Label>
          <Textfield id="closebook-timezone" value={form.timezone} onChange={(event) => set('timezone')(String(event.target.value ?? ''))} />
          <HelperMessage>Periods are cut in this timezone, e.g. Asia/Seoul.</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-rate">Hourly rate</Label>
          <Textfield id="closebook-rate" value={form.hourlyRate} onChange={(event) => set('hourlyRate')(String(event.target.value ?? ''))} />
          <HelperMessage>Charged per billable hour.</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-cost">Cost rate</Label>
          <Textfield id="closebook-cost" value={form.costRate} onChange={(event) => set('costRate')(String(event.target.value ?? ''))} />
          <HelperMessage>Internal cost per logged hour, for margin.</HelperMessage>
        </Stack>
      </Inline>

      <Inline space="space.200" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="closebook-budget-hours">Budget hours</Label>
          <Textfield id="closebook-budget-hours" value={form.budgetHours} onChange={(event) => set('budgetHours')(String(event.target.value ?? ''))} />
          <HelperMessage>Contracted hours for the period.</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-budget-amount">Budget amount</Label>
          <Textfield id="closebook-budget-amount" value={form.budgetAmount} onChange={(event) => set('budgetAmount')(String(event.target.value ?? ''))} />
          <HelperMessage>Optional fixed fee or not-to-exceed amount.</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-lookback">Unbilled lookback (days)</Label>
          <Textfield
            id="closebook-lookback"
            value={form.unbilledLookbackDays}
            onChange={(event) => set('unbilledLookbackDays')(String(event.target.value ?? ''))}
          />
          <HelperMessage>How far back “unbilled work” looks when no dates are given.</HelperMessage>
        </Stack>
      </Inline>

      <Inline space="space.200" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="closebook-billable-labels">Billable labels</Label>
          <Textfield id="closebook-billable-labels" value={form.billableLabels} onChange={(event) => set('billableLabels')(String(event.target.value ?? ''))} />
          <HelperMessage>Comma separated, e.g. billable, client-work</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-internal-labels">Internal labels</Label>
          <Textfield id="closebook-internal-labels" value={form.internalLabels} onChange={(event) => set('internalLabels')(String(event.target.value ?? ''))} />
          <HelperMessage>Comma separated, e.g. internal, admin</HelperMessage>
        </Stack>
      </Inline>

      <Inline space="space.200" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="closebook-billable-components">Billable components</Label>
          <Textfield
            id="closebook-billable-components"
            value={form.billableComponents}
            onChange={(event) => set('billableComponents')(String(event.target.value ?? ''))}
          />
          <HelperMessage>e.g. Delivery</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-internal-components">Internal components</Label>
          <Textfield
            id="closebook-internal-components"
            value={form.internalComponents}
            onChange={(event) => set('internalComponents')(String(event.target.value ?? ''))}
          />
          <HelperMessage>e.g. Internal, Sales</HelperMessage>
        </Stack>
        <Stack space="space.050">
          <Label labelFor="closebook-billable-types">Billable issue types</Label>
          <Textfield
            id="closebook-billable-types"
            value={form.billableIssueTypes}
            onChange={(event) => set('billableIssueTypes')(String(event.target.value ?? ''))}
          />
          <HelperMessage>e.g. Story, Task</HelperMessage>
        </Stack>
      </Inline>

      <Inline space="space.100" alignBlock="center">
        <Toggle
          id="closebook-heuristics"
          isChecked={form.useHeuristics}
          onChange={(event) => setForm((current) => ({ ...current, useHeuristics: Boolean(event.target.checked) }))}
        />
        <Label labelFor="closebook-heuristics">Use heuristic labels (billable, internal, …) when no rule matches</Label>
      </Inline>

      <Box>
        <Button appearance="primary" isDisabled={busy} onClick={() => onSave(toPayload(form))}>
          Save rules
        </Button>
      </Box>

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
          <Heading as="h4" size="xsmall">
            Reopen work that was marked as billed by mistake
          </Heading>
          <Inline space="space.100">
            <Textfield
              id="closebook-reopen"
              placeholder="ACME-123, ACME-124"
              value={reopenKeys}
              onChange={(event) => setReopenKeys(String(event.target.value ?? ''))}
            />
            <Button
              appearance="subtle"
              isDisabled={busy || reopenKeys.trim() === ''}
              onClick={() => {
                onReopen(
                  reopenKeys
                    .split(',')
                    .map((key) => key.trim())
                    .filter(Boolean),
                );
                setReopenKeys('');
              }}
            >
              Reopen
            </Button>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}
