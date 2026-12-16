/**
 * Work classification: billable vs internal vs "needs review".
 *
 * The order is deliberate and is the core of Closebook's billing logic:
 *
 *   1. explicit internal rules   (a label `internal` always wins)
 *   2. explicit billable rules   (labels / components / issue types per project)
 *   3. internal heuristics       (`admin`, `pto`, component `Sales`, …)
 *   4. billable heuristics       (`billable`, `client`, component `Delivery`, …)
 *   5. unclassified              → "needs review", never guessed into a bucket
 *
 * Matching is case-insensitive and whole-value: a label `billable-2026` does not
 * match `billable`, because a silent wrong guess costs more than a review.
 */

import type { BillingRules, ClassificationResult } from '../../shared/types';
import { signalGroups } from './rules';

export interface ClassifyInput {
  labels: string[];
  components: string[];
  issueType: string;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function matches(value: string, candidates: string[]): boolean {
  const target = normalize(value);
  return candidates.some((candidate) => normalize(candidate) === target);
}

/**
 * Classify one issue.
 *
 * @param issue Labels, components and issue type of the Jira issue.
 * @param rules The project's billing rules (already normalised).
 */
export function classifyIssue(issue: ClassifyInput, rules: BillingRules): ClassificationResult {
  const labels = (issue.labels ?? []).filter(Boolean);
  const components = (issue.components ?? []).filter(Boolean);
  const issueType = issue.issueType ?? '';

  for (const group of signalGroups(rules)) {
    const values = group.field === 'label' ? labels : group.field === 'component' ? components : [issueType];

    for (const value of values) {
      if (matches(value, group.values)) {
        return {
          classification: group.classification,
          matchedBy: group.field,
          match: value,
          source: group.source,
        };
      }
    }
  }

  return {
    classification: 'unclassified',
    matchedBy: 'none',
    match: null,
    source: 'none',
  };
}

/** True when the answer came from a heuristic or from nothing at all. */
export function needsReview(result: ClassificationResult): boolean {
  return result.classification === 'unclassified' || result.source === 'heuristic';
}
