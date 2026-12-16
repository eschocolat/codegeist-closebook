import { describe, expect, it } from 'vitest';
import { classifyIssue, needsReview } from '../src/backend/core/classify';
import { makeRules } from './fixtures';

const plain = { labels: [] as string[], components: [] as string[], issueType: 'Task' };

describe('classifyIssue', () => {
  it('uses an explicit project rule before any heuristic', () => {
    const rules = makeRules({ billableLabels: ['client-work'] });
    expect(classifyIssue({ ...plain, labels: ['client-work'] }, rules)).toEqual({
      classification: 'billable',
      matchedBy: 'label',
      match: 'client-work',
      source: 'rule',
    });
  });

  it('lets an internal rule win over a billable rule on the same issue', () => {
    const rules = makeRules({ billableLabels: ['billable'], internalLabels: ['internal'] });
    const result = classifyIssue({ ...plain, labels: ['billable', 'internal'] }, rules);
    expect(result.classification).toBe('internal');
    expect(result.match).toBe('internal');
  });

  it('matches on components', () => {
    const rules = makeRules({ billableComponents: ['Delivery'] });
    expect(classifyIssue({ ...plain, components: ['Delivery'] }, rules)).toMatchObject({
      classification: 'billable',
      matchedBy: 'component',
      match: 'Delivery',
      source: 'rule',
    });
  });

  it('matches on issue type', () => {
    const rules = makeRules({ billableIssueTypes: ['Story'] });
    expect(classifyIssue({ ...plain, issueType: 'Story' }, rules)).toMatchObject({
      classification: 'billable',
      matchedBy: 'issue-type',
    });
  });

  it('falls back to heuristics and marks the result as a guess', () => {
    const rules = makeRules();
    const result = classifyIssue({ ...plain, labels: ['Billable'] }, rules);
    expect(result.classification).toBe('billable');
    expect(result.source).toBe('heuristic');
    expect(needsReview(result)).toBe(true);
  });

  it('does not classify anything when heuristics are switched off and no rule matches', () => {
    const rules = makeRules({ useHeuristics: false });
    const result = classifyIssue({ ...plain, labels: ['billable'] }, rules);
    expect(result.classification).toBe('unclassified');
    expect(result.source).toBe('none');
    expect(needsReview(result)).toBe(true);
  });

  it('never matches a label that merely contains the keyword', () => {
    const rules = makeRules();
    expect(classifyIssue({ ...plain, labels: ['billable-2026'] }, rules).classification).toBe('unclassified');
  });

  it('is case-insensitive in both directions', () => {
    const rules = makeRules({ internalLabels: ['INTERNAL'] });
    expect(classifyIssue({ ...plain, labels: ['internal'] }, rules).classification).toBe('internal');
  });

  it('reports unclassified when nothing matches', () => {
    expect(classifyIssue(plain, makeRules({ useHeuristics: false }))).toEqual({
      classification: 'unclassified',
      matchedBy: 'none',
      match: null,
      source: 'none',
    });
  });

  it('treats a rule match as reviewed even when it also has a heuristic label', () => {
    const rules = makeRules({ billableLabels: ['customer'] });
    const result = classifyIssue({ ...plain, labels: ['customer', 'billable'] }, rules);
    expect(result.source).toBe('rule');
    expect(needsReview(result)).toBe(false);
  });
});
