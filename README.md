# Closebook

**Month-end billing for Jira projects — and the same numbers available to every AI agent, as MCP tools.**

Closebook reads a Jira project's issues and worklogs, works out what is billable and what is
internal, tracks how much of the budget is gone, and shows what has not been invoiced yet. The
dashboard lives on the Jira project page; the calculations are also exposed through a
`rovo:mcp` module, so Rovo Studio agents — or any MCP-compatible client such as Claude or
ChatGPT — can ask "what should we invoice this month?" and get an answer built from the same
rules, not from a language model's imagination.

Built for the Atlassian Codegeist 2026 hackathon (bonus category: **Best app with Atlassian MCP**).

---

## Why

A 2–10 person studio bills by the month. On the last Friday someone opens Jira, filters the
month's issues by hand, guesses which tickets the client pays for, copies hours into a
spreadsheet, checks the budget, and writes a status email. That is half a day of work, and it
is wrong often enough that it gets double-checked anyway.

The numbers already exist in Jira. What is missing is the *billing layer*: a per-project rule
set, a definition of "billable", a budget, a record of what was invoiced, and a summary that
can be handed to a client or to an agent without retyping anything.

Closebook is that layer. It is deliberately small: no external servers, no data leaves the
Jira site, no issue is ever modified.

---

## What it does

| Area | What Closebook answers |
| --- | --- |
| Hours | How many hours were logged in this period, by issue and by person? |
| Billing split | How much is billable, how much is internal, how much could not be classified? |
| Unbilled work | Which billable issues have not been marked as invoiced yet, and what are they worth? |
| Budget | What percentage of the contracted hours (or fixed fee) is gone, at what pace, projected to the end of the period? |
| Margin | Revenue at the billing rate, cost at the loaded rate, and the margin between them. |
| Client update | A Markdown update that a human can send: work completed, effort by person, budget use, value. |
| Agent access | The same four questions as MCP tools: `get_billing_summary`, `list_unbilled_work`, `draft_client_update`, `explain_budget_variance`. |

The panel has four screens: **Overview** (KPIs, budget bar, hours by week, issue table with a
"Mark billed" action), **Unbilled work**, **Billing rules**, **Client update** (with a copy button).

---

## Architecture

```
Jira project page (UI Kit 2, render: native)          Rovo Studio agent / Claude / ChatGPT
        │                                                          │
        │ invoke()                              rovo:mcp → MCP endpoint
        ▼                                                          ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ resolver (src/backend/resolver.ts)      actions (src/backend/actions.ts)  │
│        └──────────────┬──────────────────────────────┬───────────────────┘
│                       ▼                              │
│                service.ts (rules + Jira + ledger)    │
│         ┌─────────────┼──────────────┐               │
│         ▼             ▼              ▼               │
│   core/aggregate  jira.ts        store.ts            │
│   core/classify   (@forge/api    (@forge/kvs)        │
│   core/rules       asUser)       rules + billed      │
│   core/render                    ledger              │
│   core/dates                                          │
└───────────────────────────────────────────────────────┴───────────────────┘
```

Everything under `src/backend/core/` is pure TypeScript: no Forge APIs, no I/O. That is where
the money is calculated, and it is covered by unit tests. `jira.ts` and `store.ts` are the only
modules that touch the platform, and they are tested against an in-memory KVS and a fake Jira.

### Code map

```
manifest.yml                     modules: jira:projectPage, rovo:mcp, 4 × action, 5 × function
skill.md                         open-source skill file for third-party agents
SUBMISSION.md                    Devpost write-up and 5-minute demo script
src/index.ts                     function entry (resolver handler + 4 action handlers)
src/shared/types.ts              plain data contracts shared by backend and UI
src/shared/format.ts             hours / money / percentage formatting
src/backend/core/dates.ts        timezone-aware periods, DST-safe day boundaries
src/backend/core/period.ts       "which month did you mean"
src/backend/core/rules.ts        rule defaults, validation, precedence
src/backend/core/classify.ts     billable / internal / needs review
src/backend/core/aggregate.ts    totals, budget burn, margin, unbilled detection, alerts
src/backend/core/render.ts       deterministic texts and the client-update draft
src/backend/core/jql.ts          JQL construction (validated, injection-safe)
src/backend/jira.ts              Jira REST: /search/jql paging + per-issue worklogs
src/backend/store.ts              Forge KVS: rules per project, billed-issue ledger
src/backend/service.ts           orchestration shared by the UI and the tools
src/backend/resolver.ts          UI resolver (5 functions)
src/backend/actions.ts           the four MCP tools
src/frontend/                    UI Kit 2 panel
tests/                           110 unit and contract tests
```

---

## How the numbers are calculated

### 1. Period

A period is an **inclusive date range in the project's timezone** (`rules.timezone`, default
`UTC`). Jira stores worklogs as instants; a worklog at `2026-12-01T00:30+0900` belongs to
December for a Seoul studio and to November for a UTC one. Closebook resolves each day
boundary to an instant (`startOfDayInstant`), so DST transitions are handled by the runtime's
`Intl` data rather than by arithmetic on fixed offsets.

### 2. Classification (the part that decides the invoice)

Rules are evaluated in this order, first match wins:

1. **explicit internal** — labels, components or issue types configured by the project
2. **explicit billable** — labels, components or issue types configured by the project
3. **internal heuristics** — `internal`, `non-billable`, `admin`, `overhead`, `rnd`, `pto`, …
4. **billable heuristics** — `billable`, `client`, `client-work`, `customer`, component `Delivery`, …
5. **unclassified** → shown as *needs review*, never silently counted as billable or internal

Matching is whole-value and case-insensitive: `billable-2026` does **not** match `billable`.
Every issue carries its reason (`label: billable`, `component: Delivery (heuristic)`), and the
summary reports how many issues were decided by a rule versus a guess. Projects that want exact
billing can switch heuristics off entirely.

### 3. Budget

* `billableBurnPct = billableHours / budgetHours × 100` — what the client is actually charged.
* `totalBurnPct` also includes internal work, to show what the same budget would look like if it
  were charged.
* `projectedBurnPct` extrapolates the current pace to the end of the period (only while the
  period is still running).
* A fixed-fee budget (`budgetAmount`) is tracked by value instead of hours.
* Status: `over` when burn passes 100%, `at-risk` from 85% or when the pace projects past 100%,
  `ok` otherwise, `unknown` when nothing is configured.

### 4. Margin

`revenue = billableHours × hourlyRate`, `cost = loggedHours × costRate`,
`margin = revenue − cost`. If either rate is missing the field is `null` and the UI says what to
configure instead of showing a fake zero.

### 5. Unbilled work

Closebook never writes to Jira. "Billed" is an app-side fact, recorded per issue in Forge KVS
(`billed-<PROJECT>-<ISSUE>`). Unbilled work = billable issues with logged time and no ledger
entry. Marking is reversible (reopen by issue key), and the ledger is what makes the
`list_unbilled_work` tool meaningful months later.

### 6. Rounding

Seconds are summed and converted to hours once, so a hundred one-minute worklogs do not drift.
Money and percentages are rounded to 2 / 1 decimals for display only.

---

## Data, scopes and privacy

| Scope | Why |
| --- | --- |
| `read:jira-work` | Read issues, worklogs and project names |
| `read:jira-user` | Resolve assignee and worklog author display names |
| `storage:app` | Store billing rules and the billed-issue ledger in Forge KVS |

* All Jira reads run **as the invoking user** (`api.asUser()`); Closebook can never see a project
  the person using it could not open in Jira.
* Closebook **writes nothing to Jira** — no labels, no comments, no issue updates. The only
  writes are its own KVS keys, scoped to the installation.
* No external servers, no Forge LLM calls, no third-party egress. Text generation uses
  deterministic templates, so a wrong figure can never be a hallucinated one.
* The MCP tools only expose data from the site where the app is installed, and are evaluated
  with the calling user's permissions.

---

## Install and deploy

Prerequisites: Node.js 20+, the Forge CLI (`npm i -g @forge/cli`), an Atlassian account with a
Jira site where you can install apps, and Rovo activated on the site if you want the tools in
Rovo Studio.

```bash
npm install
npm test                 # 113 tests, no network needed
npx forge login

npx forge register       # creates the app and writes app.id into manifest.yml

npx forge deploy         # production environment
npx forge install        # choose Jira, then your site
```

Open a Jira project → **Apps** → **Closebook**. The panel appears in the project's app navigation.

### Try it without data setup

Any project with worklogs works. If you want a clean demo, create a project with:

* issues labelled `billable` (customer work) and `internal` (overhead),
* a component `Delivery` on client-facing issues,
* worklogs across the current month from one or more accounts,
* optionally an issue with no label at all — that is the "needs review" case.

Then open **Billing rules** and set a rate, a cost rate and a budget in hours. The Overview tab
recalculates immediately.

### Use the tools from Rovo Studio

Rovo must be enabled for the site (Atlassian only enable it for organizations on a verified
business domain), otherwise the agent's **Connected apps** list stays empty.

1. In Jira, open **Rovo** → agent selector → **Create agent**.
2. **Add tools** → **Connected apps** → **Closebook** → add all four tools → **Publish**.
3. Ask: *"Using Closebook, what should we invoice for ACME this month?"*

### Use the tools from an external MCP client (Preview)

External exposure is off by default and is switched on per site:

1. **Atlassian Administration** → **Apps** → **Sites** → your site → **Connected apps**.
2. Select the **Closebook** app and enable the tools you want to expose.
3. Connect the client to:

   ```
   https://mcp.atlassian.com/forge/<appId>
   ```

   `<appId>` is the UUID in `app.id` in `manifest.yml` (after `forge register`). The client opens
   an OAuth 2.1 consent screen where the user picks the site and approves the scopes.

A ready-to-use agent skill file is included as [`skill.md`](./skill.md): drop it into a client that
supports skills and the agent knows when and how to call each tool.

---

## Local development

```bash
npm run tunnel        # forge tunnel — live-reload the panel against your site
npm test              # unit + contract tests
npm run test:watch
npm run typecheck     # tsc for app and tests
npm run lint          # forge lint (needs `forge login` and a registered app)
```

The tests need no Atlassian account:

* `tests/dates.test.ts` — timezones, DST, period maths
* `tests/rules.test.ts` — rule validation, precedence
* `tests/classify.test.ts` — billable / internal / needs-review decisions
* `tests/aggregate.test.ts` — totals, budget, margin, unbilled, rounding
* `tests/render.test.ts` — tool output and the client-update draft
* `tests/jql.test.ts` — JQL construction and period resolution
* `tests/actions.test.ts` — actions → service → fake Jira + in-memory KVS
* `tests/manifest.test.ts` — validates `manifest.yml` against `@forge/manifest`'s schema and
  checks every module cross-reference

---

## Rules reference

| Field | Meaning |
| --- | --- |
| `currency` | ISO 4217 code, display only (no FX conversion) |
| `timezone` | IANA zone used to cut periods and bucket days |
| `hourlyRate` | Charged per billable hour |
| `costRate` | Loaded internal cost per logged hour (margin) |
| `budgetHours` | Contracted hours for the period |
| `budgetAmount` | Fixed fee / not-to-exceed amount (optional) |
| `billableLabels`, `internalLabels` | Comma-separated labels; internal wins |
| `billableComponents`, `internalComponents` | Components, same precedence |
| `billableIssueTypes`, `internalIssueTypes` | Issue types, same precedence |
| `unbilledLookbackDays` | Window used by `list_unbilled_work` when no dates are given (1–365, default 45) |
| `useHeuristics` | Apply the built-in label/component guesses |

Rules are stored per project in Forge KVS, validated on read and on write, and every change is
attributed to the account that saved it.

---

## Limitations and next steps

* **One period at a time.** A summary covers a single date range; multi-month rollups are a
  natural next step.
* **Issue cap per call.** Up to 200 issues with worklogs are analysed in one request (`MAX_ISSUES`),
  and the panel tells you when the cap was hit so a narrower range can be chosen.
* **Billed is all-or-nothing per issue.** Partial invoicing of one issue is not modelled; the
  ledger records hours at the time of marking so an audit trail exists.
* **No FX.** Amounts are single-currency by design; a rate table would be the next thing to add.
* **Rovo MCP is in Preview.** External client exposure requires the admin toggle above and can
  change under Atlassian's preview policy.

## License

MIT — see [LICENSE](./LICENSE).
