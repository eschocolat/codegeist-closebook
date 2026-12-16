import { describe, expect, it } from 'vitest';
import { JqlError, assertProjectKey, buildWorklogPeriodJql } from '../src/backend/core/jql';
import { resolvePeriod } from '../src/backend/core/period';

describe('JQL', () => {
  it('filters on worklog date inside the project', () => {
    expect(buildWorklogPeriodJql('acme', { from: '2026-12-01', to: '2026-12-31' })).toBe(
      'project = "ACME" AND worklogDate >= "2026-12-01" AND worklogDate <= "2026-12-31" ORDER BY key ASC',
    );
  });

  it('validates the project key before it reaches JQL', () => {
    expect(assertProjectKey(' acme ')).toBe('ACME');
    expect(() => assertProjectKey('ACME" OR project = "OTHER')).toThrow(JqlError);
    expect(() => assertProjectKey('acme-1')).toThrow(JqlError);
    expect(() => assertProjectKey('')).toThrow(JqlError);
  });

  it('validates the dates before they reach JQL', () => {
    expect(() => buildWorklogPeriodJql('ACME', { from: '2026-12-31', to: '2026-12-01' })).not.toThrow();
    expect(() => buildWorklogPeriodJql('ACME', { from: 'December', to: '2026-12-01' })).toThrow(/fromDate/);
  });
});

describe('resolvePeriod', () => {
  const asOf = '2026-12-17';

  it('defaults to the current month', () => {
    expect(resolvePeriod({}, asOf)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('uses exactly the dates it is given', () => {
    expect(resolvePeriod({ from: '2026-11-15', to: '2026-11-30' }, asOf)).toEqual({ from: '2026-11-15', to: '2026-11-30' });
  });

  it('expands a single date to its month', () => {
    expect(resolvePeriod({ from: '2026-11-15' }, asOf)).toEqual({ from: '2026-11-15', to: '2026-11-30' });
    expect(resolvePeriod({ to: '2026-11-30' }, asOf)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('rejects a reversed range', () => {
    expect(() => resolvePeriod({ from: '2026-12-31', to: '2026-12-01' }, asOf)).toThrow();
  });
});
