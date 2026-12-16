/** Small display helpers shared by the MCP tools, the drafts and the UI. */

export function formatHours(hours: number | null): string {
  if (hours === null) {
    return '—';
  }
  return `${hours.toFixed(hours % 1 === 0 ? 0 : 1)} h`;
}

export function formatMoney(amount: number | null, currency: string): string {
  if (amount === null) {
    return '—';
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function formatPct(value: number | null, digits = 1): string {
  if (value === null) {
    return '—';
  }
  return `${value.toFixed(digits)}%`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Escape the characters that would break a Markdown table cell. */
export function escapeTableCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}
