/**
 * Deciding which dates a caller means.
 *
 * Kept pure (and separate from the service) because "which month did you mean"
 * is the kind of ambiguity that silently changes an invoice.
 */

import type { Period } from '../../shared/types';
import { monthBounds, normalizePeriod } from './dates';

export interface DateQuery {
  from?: string | null;
  to?: string | null;
}

/**
 * - both dates  → exactly that period
 * - only `from` → the whole month that starts on `from`
 * - only `to`   → the whole month that ends on `to`
 * - neither     → the current month in the project's timezone
 */
export function resolvePeriod(query: DateQuery, asOf: string): Period {
  const from = query.from?.trim() || null;
  const to = query.to?.trim() || null;

  if (from && to) {
    return normalizePeriod({ from, to });
  }
  if (from) {
    return normalizePeriod({ from, to: monthBounds(from).to });
  }
  if (to) {
    return normalizePeriod({ from: monthBounds(to).from, to });
  }
  return normalizePeriod(monthBounds(asOf));
}
