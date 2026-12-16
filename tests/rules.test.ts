import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCY,
  DEFAULT_LOOKBACK_DAYS,
  DEFAULT_TIMEZONE,
  RulesValidationError,
  defaultRules,
  describeRules,
  hasCustomClassification,
  normalizeRules,
  signalGroups,
} from '../src/backend/core/rules';
import { makeRules, PROJECT } from './fixtures';

describe('defaultRules', () => {
  it('starts with heuristics on and no money configured', () => {
    const rules = defaultRules(PROJECT);
    expect(rules.projectKey).toBe('ACME');
    expect(rules.currency).toBe(DEFAULT_CURRENCY);
    expect(rules.timezone).toBe(DEFAULT_TIMEZONE);
    expect(rules.useHeuristics).toBe(true);
    expect(rules.unbilledLookbackDays).toBe(DEFAULT_LOOKBACK_DAYS);
    expect(rules.hourlyRate).toBeNull();
    expect(rules.budgetHours).toBeNull();
  });
});

describe('normalizeRules', () => {
  it('upper-cases the project key and validates its shape', () => {
    expect(normalizeRules({ projectKey: ' acme ' }).projectKey).toBe('ACME');
    expect(() => normalizeRules({ projectKey: 'not a key' })).toThrow(RulesValidationError);
    expect(() => normalizeRules({ projectKey: '' })).toThrow(RulesValidationError);
  });

  it('accepts a comma separated string for label lists, lower-cases and de-duplicates them', () => {
    const rules = normalizeRules({ projectKey: PROJECT, billableLabels: 'Billable, client ,BILLABLE' });
    expect(rules.billableLabels).toEqual(['billable', 'client']);
  });

  it('keeps component and issue type casing but removes duplicates', () => {
    const rules = normalizeRules({ projectKey: PROJECT, billableComponents: ['Delivery', 'delivery'] });
    expect(rules.billableComponents).toEqual(['Delivery']);
  });

  it('parses numbers sent as strings from the UI', () => {
    const rules = normalizeRules({ projectKey: PROJECT, hourlyRate: '120.5', costRate: '1,000', budgetHours: '80' });
    expect(rules.hourlyRate).toBe(120.5);
    expect(rules.costRate).toBe(1000);
    expect(rules.budgetHours).toBe(80);
  });

  it('treats an empty value as "not configured"', () => {
    const rules = normalizeRules({ projectKey: PROJECT, hourlyRate: '' , budgetHours: null });
    expect(rules.hourlyRate).toBeNull();
    expect(rules.budgetHours).toBeNull();
  });

  it('rejects negative or non-numeric money values', () => {
    expect(() => normalizeRules({ projectKey: PROJECT, hourlyRate: -1 })).toThrow(/must not be negative/);
    expect(() => normalizeRules({ projectKey: PROJECT, hourlyRate: 'lots' })).toThrow(/must be a number/);
  });

  it('validates the currency and the timezone', () => {
    expect(normalizeRules({ projectKey: PROJECT, currency: 'krw' }).currency).toBe('KRW');
    expect(() => normalizeRules({ projectKey: PROJECT, currency: 'W0N' })).toThrow(/ISO 4217/);
    expect(() => normalizeRules({ projectKey: PROJECT, timezone: 'Mars/Olympus' })).toThrow(/IANA timezone/);
  });

  it('bounds the unbilled lookback window', () => {
    expect(normalizeRules({ projectKey: PROJECT, unbilledLookbackDays: '30' }).unbilledLookbackDays).toBe(30);
    expect(() => normalizeRules({ projectKey: PROJECT, unbilledLookbackDays: 0 })).toThrow(/between 1 and 365/);
    expect(() => normalizeRules({ projectKey: PROJECT, unbilledLookbackDays: 400 })).toThrow(/between 1 and 365/);
  });

  it('parses booleans for the heuristic switch', () => {
    expect(normalizeRules({ projectKey: PROJECT, useHeuristics: 'false' }).useHeuristics).toBe(false);
    expect(normalizeRules({ projectKey: PROJECT, useHeuristics: 'yes' }).useHeuristics).toBe(true);
    expect(() => normalizeRules({ projectKey: PROJECT, useHeuristics: 'maybe' })).toThrow(/true or false/);
  });

  it('merges over existing rules instead of resetting unspecified fields', () => {
    const base = makeRules({ hourlyRate: 100, billableLabels: ['billable'], budgetHours: 40 });
    const merged = normalizeRules({ projectKey: PROJECT, costRate: 40 }, base);
    expect(merged.hourlyRate).toBe(100);
    expect(merged.billableLabels).toEqual(['billable']);
    expect(merged.budgetHours).toBe(40);
    expect(merged.costRate).toBe(40);
  });
});

describe('signalGroups', () => {
  it('evaluates explicit internal rules before explicit billable rules', () => {
    const groups = signalGroups(makeRules({ internalLabels: ['internal'], billableLabels: ['billable'] }));
    expect(groups[0]).toMatchObject({ classification: 'internal', source: 'rule' });
    expect(groups.find((group) => group.classification === 'billable')).toMatchObject({ source: 'rule' });
  });

  it('puts heuristics after every explicit rule', () => {
    const groups = signalGroups(makeRules({ billableLabels: ['billable'] }));
    const firstHeuristic = groups.findIndex((group) => group.source === 'heuristic');
    const lastRule = groups.map((group) => group.source).lastIndexOf('rule');
    expect(firstHeuristic).toBeGreaterThan(lastRule);
  });

  it('drops heuristics when the project switches them off', () => {
    const groups = signalGroups(makeRules({ useHeuristics: false }));
    expect(groups.every((group) => group.source === 'rule')).toBe(true);
  });
});

describe('description helpers', () => {
  it('knows whether a project configured anything', () => {
    expect(hasCustomClassification(defaultRules(PROJECT))).toBe(false);
    expect(hasCustomClassification(makeRules({ billableLabels: ['billable'] }))).toBe(true);
  });

  it('describes the active rules on one line', () => {
    const text = describeRules(
      makeRules({ hourlyRate: 100, budgetHours: 60, billableLabels: ['billable'], internalComponents: ['Sales'] }),
    );
    expect(text).toContain('100/h');
    expect(text).toContain('budget 60 h');
    expect(text).toContain('billable labels: billable');
    expect(text).toContain('internal components: Sales');
    expect(text).toContain('heuristics on');
  });
});
