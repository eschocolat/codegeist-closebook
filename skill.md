---
name: closebook-billing
description: Month-end billing for Jira projects. Use when someone asks what to invoice, which hours are billable, how much budget is left, why a project is over budget, or asks for a client billing update — for a Jira project tracked with the Closebook app.
version: 1.0.0
license: MIT
---

# Closebook billing skill

Closebook is a Forge app for Jira that turns worklogs into billing facts. This skill teaches an
agent when to call its tools, how to read what they return, and what it must never invent.

The tools are exposed through Atlassian's MCP server (`rovo:mcp`) and can be called from a Rovo
Studio custom agent or from any MCP-compatible client.

## When to use this skill

Use it when the user asks any of:

* "What should we invoice for `<project>` this month?"
* "How many billable hours did we log?"
* "What is still unbilled / what did we forget to invoice?"
* "How much budget is left / why are we over budget?"
* "Draft a client update / invoice cover note for `<project>`."

Do **not** use it for timesheet entry, worklog edits, or estimates — Closebook is read-only. It
never creates or changes Jira issues, worklogs, labels or comments.

## Tools

| Tool | Inputs | Returns |
| --- | --- | --- |
| `get_billing_summary` | `projectKey` (required), `fromDate`, `toDate` (`YYYY-MM-DD`, optional) | Hours totals, billable/internal/unclassified split, money (rate, billable value, cost, margin), budget burn and projection, issues with their classification reason, people, alerts, and the rules in effect. |
| `list_unbilled_work` | `projectKey` (required), `fromDate`, `toDate` (optional) | Billable issues with logged time that are not marked as billed, with hours, value, last worked date and classification reason. Without dates it uses the project's lookback window (default 45 days). |
| `draft_client_update` | `projectKey` (required), `fromDate`, `toDate`, `clientName`, `authorName` (optional) | A Markdown billing/status update: work completed table, effort by person, budget use, billable value, internal-work note. Deterministic — safe to send after a human review. |
| `explain_budget_variance` | `projectKey` (required), `fromDate`, `toDate` (optional) | Why the budget is over or under: largest billable consumers, internal hours absorbed, unclassified remainder, pace projection to period end. |

Dates are inclusive and are interpreted in the project's configured timezone (the tool output
states which). If dates are omitted the tools use the current month.

## Recipes

**"What should we invoice this month?"**

1. `get_billing_summary` with just the project key.
2. `list_unbilled_work` for the same period.
3. Answer with: billable hours, unbilled hours and value, and any issue the output marks as
   *needs review* — those may change the invoice, so surface them instead of hiding them.

**"Why are we over budget?"**

1. `explain_budget_variance` for the period the user means.
2. Quote the drivers it returns (issue, hours, share) rather than summarising them away.
3. If the output says no budget is configured, say that and offer to note a budget in the
   Closebook project page — never assume a budget.

**"Write the client update."**

1. `draft_client_update` with `clientName`/`authorName` if the user gave them.
2. Return the Markdown as-is; make clear it is a draft for a human to review and send.

## How to read the output

* **billable / internal / unclassified** — `unclassified` means no rule matched. It is *not*
  billable and *not* internal. Report it as "needs review" and say which issue.
* **`label: billable (heuristic)`** — the classification came from a built-in guess, not the
  project's rules. Mention it when the number is material; suggest adding the rule in the
  Closebook panel.
* **`[warning]` / `[critical]` alerts** — pass them on. They are the reason a number may change
  after review (e.g. missing rate, unbilled work, budget at risk).
* **`Status: over|at-risk|ok|unknown`** — `unknown` means no budget is configured; do not describe
  it as "on track".
* **"Closebook could not complete the request: …"** — a validation or permission problem. Read the
  message; if it asks for a `projectKey`, ask the user which project they mean. Do not retry the
  same call unchanged.

## Guardrails

* **Never calculate or estimate hours, rates, budgets or dates yourself.** Every figure must come
  from a tool result. If a tool did not return it, it is unknown.
* **Never invent a project key.** Ask, or use the project the conversation is about.
* **Do not mark work as billed.** Billed is a human decision made in the Closebook panel; the
  tools cannot set it, and you should not imply that you did.
* **Respect permissions.** The tools run with the calling user's Jira permissions. A permission
  error is normal for a project the user cannot browse — say so instead of retrying.
* **Client-facing text needs a human.** `draft_client_update` produces a draft; state that clearly
  before the user sends it.
* **One period per answer.** If the user asks for a trend across months, call the tool once per
  month and compare, labelling each period.

## Example

> User: "What do we still need to invoice for the ACME project?"

1. `list_unbilled_work({ "projectKey": "ACME" })`
2. Reply: *"3 issues, 14.5 h, about $1,450 at the configured rate: ACME-42 (9.5 h), ACME-51 (3 h,
   classified by heuristic) and ACME-58 (2 h). Closebook also flags 1.5 h on ACME-60 as needing
   review before invoicing."*

Note what that answer does: it quotes the tool, distinguishes a heuristic guess from a rule, and
surfaces the unclassified hours instead of rounding them into the total.
