import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';

import type { BillingRules, BillingSummary, Period } from '../shared/types';
import { monthBounds, previousMonthBounds } from '../backend/core/dates';
import { formatPeriod } from '../backend/core/dates';
import { OverviewSection } from './components/OverviewSection';
import { PeriodBar, type PeriodPreset } from './components/PeriodBar';
import { RulesSection } from './components/RulesSection';
import { UnbilledSection } from './components/UnbilledSection';
import { UpdateSection } from './components/UpdateSection';
import {
  getClientUpdate,
  getDashboard,
  loadContext,
  markBilled as markBilledRequest,
  reopenBilled as reopenBilledRequest,
  saveRules as saveRulesRequest,
  type DashboardData,
  type RulesPatch,
} from './api';

type Section = 'overview' | 'unbilled' | 'rules' | 'update';

const SECTIONS: Array<{ id: Section; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'unbilled', label: 'Unbilled work' },
  { id: 'rules', label: 'Billing rules' },
  { id: 'update', label: 'Client update' },
];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Closebook — month-end billing for a Jira project.
 *
 * One screen per job: what did we work and what is billable (Overview), what is
 * not invoiced yet (Unbilled work), how do we classify work for this client
 * (Billing rules), and what do we tell the client (Client update).
 */
const App = () => {
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [projectName, setProjectName] = useState<string | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [section, setSection] = useState<Section>('overview');
  const [preset, setPreset] = useState<PeriodPreset>('this-month');
  const [from, setFrom] = useState<string>(() => monthBounds(localToday()).from);
  const [to, setTo] = useState<string>(() => monthBounds(localToday()).to);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [draftLoading, setDraftLoading] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const applyPreset = useCallback((nextPreset: PeriodPreset) => {
    setPreset(nextPreset);
    const today = localToday();
    if (nextPreset === 'this-month') {
      const bounds = monthBounds(today);
      setFrom(bounds.from);
      setTo(bounds.to);
    } else if (nextPreset === 'last-month') {
      const bounds = previousMonthBounds(today);
      setFrom(bounds.from);
      setTo(bounds.to);
    }
  }, []);

  // Find the project this panel is rendered in.
  useEffect(() => {
    let cancelled = false;
    loadContext().then((context) => {
      if (cancelled) {
        return;
      }
      if (!context.projectKey) {
        setError('Closebook could not tell which Jira project this page belongs to. Open it from a project’s Apps tab.');
        setLoading(false);
        return;
      }
      setProjectKey(context.projectKey);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load (or reload) the summary whenever the project or the period changes.
  useEffect(() => {
    if (!projectKey) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDashboard({ projectKey, from, to })
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.ok) {
          setData(result);
          setProjectName(result.projectName ?? null);
        } else {
          setError(result.error);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Closebook could not load this project.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectKey, from, to, refreshToken]);

  // The draft is produced by the backend (deterministic template), on demand.
  useEffect(() => {
    if (section !== 'update' || !projectKey) {
      return;
    }
    let cancelled = false;
    setDraftLoading(true);
    getClientUpdate({ projectKey, from, to })
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.ok) {
          setDraft(result.text);
        } else {
          setError(result.error);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Closebook could not draft the update.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDraftLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [section, projectKey, from, to, refreshToken]);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  const handleMarkBilled = useCallback(
    async (issueKeys: string[]) => {
      if (!projectKey) {
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const result = await markBilledRequest({ projectKey, from, to, issueKeys });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Closebook could not mark those issues as billed.');
      } finally {
        setBusy(false);
      }
    },
    [projectKey, from, to, reload],
  );

  const handleReopen = useCallback(
    async (issueKeys: string[]) => {
      if (!projectKey || issueKeys.length === 0) {
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const result = await reopenBilledRequest(projectKey, issueKeys);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Closebook could not reopen those issues.');
      } finally {
        setBusy(false);
      }
    },
    [projectKey, reload],
  );

  const handleSaveRules = useCallback(
    async (rules: RulesPatch) => {
      if (!projectKey) {
        return;
      }
      setBusy(true);
      setError(null);
      setSavedAt(null);
      try {
        const result = await saveRulesRequest(projectKey, rules);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setSavedAt(new Date().toISOString());
        reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Closebook could not save the rules.');
      } finally {
        setBusy(false);
      }
    },
    [projectKey, reload],
  );

  const summary: BillingSummary | undefined = data?.summary;
  const rules: BillingRules | undefined = data?.rules;
  const period: Period | undefined = summary?.period;

  const headerSubtitle = useMemo(() => {
    const bits: string[] = [];
    if (projectName) {
      bits.push(projectName);
    }
    if (projectKey) {
      bits.push(projectKey);
    }
    if (period) {
      bits.push(formatPeriod(period));
    }
    return bits.join(' · ');
  }, [projectName, projectKey, period]);

  if (loading && !data) {
    return (
      <Box padding="space.300">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>Reading this project’s worklogs…</Text>
        </Inline>
      </Box>
    );
  }

  return (
    <Box padding="space.300">
      <Stack space="space.300">
        <Inline space="space.200" alignBlock="center" spread="space-between">
          <Stack space="space.025">
            <Heading as="h1">Closebook</Heading>
            <Text color="color.text.subtle">{headerSubtitle || 'Month-end billing'}</Text>
          </Stack>
          <Button appearance="subtle" isDisabled={loading || busy} onClick={reload}>
            Refresh
          </Button>
        </Inline>

        <PeriodBar
          preset={preset}
          from={from}
          to={to}
          disabled={loading || busy}
          onPreset={applyPreset}
          onFromChange={(value) => {
            setPreset('custom');
            setFrom(value);
          }}
          onToChange={(value) => {
            setPreset('custom');
            setTo(value);
          }}
        />

        {error ? (
          <SectionMessage appearance="error" title="Closebook could not finish this request">
            <Text>{error}</Text>
          </SectionMessage>
        ) : null}

        {data?.truncated ? (
          <SectionMessage appearance="warning" title="Large project">
            <Text>
              More issues had worklogs in this period than Closebook analyses in one call. Narrow the date range for complete
              figures.
            </Text>
          </SectionMessage>
        ) : null}

        <Inline space="space.050" shouldWrap>
          {SECTIONS.map((item) => (
            <Button key={item.id} appearance={section === item.id ? 'primary' : 'subtle'} onClick={() => setSection(item.id)}>
              {item.label}
            </Button>
          ))}
        </Inline>

        {summary && rules ? (
          <>
            {section === 'overview' ? <OverviewSection summary={summary} busy={busy || loading} onMarkBilled={handleMarkBilled} /> : null}
            {section === 'unbilled' ? <UnbilledSection summary={summary} busy={busy || loading} onMarkBilled={handleMarkBilled} /> : null}
            {section === 'rules' ? (
              <RulesSection rules={rules} busy={busy} savedAt={savedAt} onSave={handleSaveRules} onReopen={handleReopen} />
            ) : null}
            {section === 'update' ? (
              <UpdateSection text={draftLoading ? 'Generating the draft…' : draft} busy={busy || draftLoading} projectName={projectName} onRegenerate={reload} />
            ) : null}
          </>
        ) : null}

        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Text size="small" color="color.text.subtle">
            Calculations run in Forge as the person viewing this page. No worklog or issue is ever modified.
          </Text>
          {data?.generatedAt ? (
            <Text size="small" color="color.text.subtle">
              Updated {data.generatedAt.replace('T', ' ').slice(0, 16)} UTC
            </Text>
          ) : null}
        </Inline>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
