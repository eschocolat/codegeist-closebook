# Closebook — Codegeist 2026 submission kit

Everything in this file is written to be pasted into Devpost (English, as the rules require).

* **Project name:** Closebook
* **Tagline:** Month-end billing for Jira projects — for humans, and for the agents that ask about it.
* **Category:** Apps for Business Teams
* **Bonus category:** Best app with Atlassian MCP (`rovo:mcp`)
* **Repository:** this folder (MIT)
* **App type:** Atlassian Forge app (UI Kit 2 + `rovo:mcp` + `action` + Forge KVS)

---

## 1. Short description (Devpost "About" field)

> Closebook turns a Jira project into a billing system. It reads the month's issues and worklogs,
> classifies each issue as billable, internal or "needs review" using per-project rules, tracks
> budget burn and margin, and keeps a reversible record of what has been invoiced — so "what did
> we not bill?" has an answer months later.
>
> The same four calculations are exposed as MCP tools through Forge's `rovo:mcp` module. A Rovo
> Studio agent (or any MCP-compatible client such as Claude or ChatGPT) can call
> `get_billing_summary`, `list_unbilled_work`, `draft_client_update` and
> `explain_budget_variance` and get figures built from the same rules and the same code that the
> panel shows. No language model ever produces a number; the tools are deterministic, and the
> agent decides only what to say around them.

---

## 2. Long description / Explanation (what it does, how it works)

**The problem.** A small studio bills by the month. On the last Friday someone filters Jira by
hand, guesses which tickets the client pays for, copies hours into a spreadsheet, checks the
budget, and writes a status email. It takes half a day, it is often wrong, and the answer to
"has this already been invoiced?" lives in someone's head. Meanwhile the assistant everyone now
uses has no access to any of it, because billing data sits outside Jira.

**What Closebook does.**

1. **Collects** every worklog in a period using the enhanced JQL endpoint
   (`project = ACME AND worklogDate >= … AND worklogDate <= …`, `nextPageToken` paging) and
   per-issue worklog reads bounded by `startedAfter` / `startedBefore`.
2. **Classifies** each issue with per-project rules in a fixed precedence: explicit internal
   rules → explicit billable rules → internal heuristics → billable heuristics → *needs review*.
   Matching is whole-value and case-insensitive, every issue carries the reason it was
   classified, and the summary counts rule-based decisions versus guesses.
3. **Calculates** amount, cost, margin, budget burn and a pace projection to the end of the
   period. Timezone-aware, DST-safe, seconds summed before conversion to hours.
4. **Remembers** what was invoiced: a per-issue ledger in Forge KVS, written only when a human
   clicks "Mark billed" (and reversible).
5. **Drafts** a client update as Markdown from a deterministic template.
6. **Exposes all of it** through one `rovo:mcp` server with four actions, so an agent can answer
   the same questions in chat.

**How the Atlassian MCP requirement is met.** `manifest.yml` declares a single `rovo:mcp` module
(`key: closebook-mcp`, `name: Closebook billing`, `tools:` four action keys). Each tool is an
`action` module with `function`, `actionVerb: GET`, a description written for an agent's tool
selection, and typed inputs (`projectKey`, `fromDate`, `toDate`, optional `clientName` /
`authorName`). The action functions return self-describing text: period, totals, money, budget,
the issues behind the numbers, classification reasons, alerts, and a caveat when a project is
too large for one call. The same tools are therefore usable from Rovo Studio custom agents and,
once an admin enables external exposure, from any MCP client at
`https://mcp.atlassian.com/forge/<appId>`.

**Why it is not a thin wrapper.** The MCP tools do not proxy a Jira API. They run a rule engine
(classification precedence, heuristic vs rule provenance), a period engine (IANA timezones, DST,
half-open instant ranges), a budget engine (burn, pace projection, fixed fee), a margin model
(revenue vs loaded cost), and a ledger (KVS, paginated by key prefix, reversible). The four tools
are different views over that state, and the UI consumes the same service layer.

**Data handling.** All Jira access is `api.asUser()`, so the app can only read what the person
using it can read. Scopes are `read:jira-work`, `read:jira-user`, `storage:app`. Closebook writes
nothing to Jira — no labels, comments or issue edits — and calls no external service.

---

## 3. Judging criteria — how this submission addresses them

| Criterion | Evidence in this app |
| --- | --- |
| **Technological implementation** | Real Jira integration with paginated enhanced search and bounded per-issue worklog reads; a rule engine with documented precedence and provenance; timezone/DST-correct period maths; KVS ledger with prefix pagination; 110 automated tests including an action → service → fake-Jira → KVS integration suite and a manifest contract test against `@forge/manifest`'s schema. No hard-coded demo path: every figure is derived from the site's data and the project's rules. |
| **Design** | UI Kit 2 (native rendering) four-screen flow: Overview (KPI tiles, budget bar, hours-by-week chart, sortable issue table with inline "Mark billed"), Unbilled work, Billing rules (every field explained), Client update (read-only draft + copy). Empty, partial and error states all say what to do next; nothing shows a fake zero when a rate is missing. |
| **Potential impact** | The target is a 2–10 person studio that loses half a day a month to billing and cannot answer "what is still unbilled". Closebook removes the spreadsheet step, makes the billing split explainable to a client, and puts the same answers into the assistant the team already uses. |
| **Innovation** | Billing is treated as *provable state* (rules + ledger + provenance), not as a generated summary: the agent gets tools, and the numbers stay deterministic. The MCP surface is designed for the question agents actually get asked ("what should we invoice?"), not a generic Jira search. |
| **Presentation** | The demo runs the full loop in five minutes: install → panel with real worklogs → classify with rules → mark billed → ask Rovo → call the same tool from an external MCP client. Script below. |

---

## 4. Five-minute demo script

Recording notes: 1440×900, browser zoom 100%, no third-party logos or music, English UI, captions
optional. Record the *working* app — the rules require footage of the app actually running.

### Pre-recording checklist

- [ ] `forge deploy -e production` finished, then **Sharing** distribution set so the installation
      link works for reviewers (`forge install` on a clean site at least once to confirm).
- [ ] Demo site has a Jira project `ACME` with: two `billable` issues, one `internal` issue, one
      issue with no label (needs review), worklogs from two accounts this month, a `Delivery`
      component on client work.
- [ ] **Billing rules** configured: rate 100, cost rate 40, budget 60 h, labels `billable` /
      `internal`, heuristics on.
- [ ] One issue already marked billed, so the unbilled list is non-empty but not everything.
- [ ] Rovo activated; a custom agent named "Closebook billing" already has the four tools added
      (do this before recording, then show the agent's tool list).
- [ ] Admin → Connected apps has Closebook tools enabled, and your MCP client (Claude) is already
      authenticated so the consent screen does not eat 90 seconds.

### Script (timestamps approximate)

**0:00 – 0:20 — The problem.**
Talking head or title card over the Jira project: *"Every studio bills monthly. Someone opens
Jira, guesses which tickets the client pays for, and copies hours into a spreadsheet. Closebook
does that from the data that is already in Jira — and gives the same answers to your AI agent."*

**0:20 – 0:45 — Install.**
Open the installation link in a fresh browser profile → **Install** → choose the Jira site →
Jira project → **Apps** → **Closebook**. *"One click; no external servers."*

**0:45 – 1:50 — The panel.**
Overview tab. Point at the KPI tiles: logged hours, billable share with
"2 by rule · 1 by heuristic · 1 needs review", unbilled hours and value, budget burn 42%, margin.
Hover the budget bar. Scroll to the issue table: show the Billing column (`Billable`,
`Billable?`, `Internal`, `Needs review`) and read one reason out loud — *"label billable"*.
Switch the period to **Last month** and back, to show the numbers are period-scoped.

**1:50 – 2:40 — Rules change the answer.**
Open **Billing rules**. Add `workshop` to *Billable labels* and save. Back to Overview: the
"needs review" issue is now billable, the unbilled total went up, the alert count changed.
*"The rule is the product: billing is a decision the team makes once, not a guess each month."*
Then turn **heuristics off** and show the guess-based issues flip to *Needs review* — proof that
the provenance is real, not decorative.

**2:40 – 3:10 — Unbilled work.**
**Unbilled work** tab: list with hours, value, last worked. Click **Mark billed** on one issue →
it disappears and the KPI drops. Mention the ledger is reversible and that no Jira issue is
touched.

**3:10 – 4:10 — The MCP tools in Rovo.**
Open Rovo → the pre-built agent "Closebook billing" → show its tool list (four Closebook tools) →
ask: *"What should we invoice for ACME in December, and what is still unbilled?"* The agent calls
`get_billing_summary` then `list_unbilled_work`; read the returned figures aloud, then ask
*"draft the client update"* and show `draft_client_update` output. Point out that the numbers
match the panel exactly.

**4:10 – 4:45 — Any MCP client.**
Switch to Claude (or another MCP client) already connected to
`https://mcp.atlassian.com/forge/<appId>`; ask *"why is ACME over budget this month?"* → it calls
`explain_budget_variance` and returns the drivers, the internal hours absorbed and the projection.
*"Same tools, same rules, someone else's assistant."*

**4:45 – 5:00 — Close.**
Back on the panel: *"Closebook is the billing layer Jira never had: deterministic where it must be,
agent-accessible where it matters. MIT licensed, no external servers, installs in one click."*

---

## 5. Reviewer instructions (paste into the submission)

1. **Install:** open the installation link, choose your Jira site, approve the three scopes
   (`read:jira-work`, `read:jira-user`, `storage:app`). Nothing else is required.
2. **See it:** open any Jira project with worklogs → **Apps** → **Closebook**. With no worklogs in
   the selected month the panel shows an empty state instead of failing.
3. **Configure:** **Billing rules** → set an hourly rate, a cost rate and a budget in hours, and
   list the labels or components your project uses for client work. Save; the Overview updates.
4. **Use the tools in Rovo:** Rovo → **Create agent** → **Add tools** → **Connected apps** →
   **Closebook** → add the four tools → publish → ask *"what should we invoice this month?"*
5. **Use the tools from an external MCP client:** Atlassian Administration → **Apps** → **Sites** →
   your site → **Connected apps** → enable Closebook's tools → connect a client to
   `https://mcp.atlassian.com/forge/<appId>` and approve the OAuth consent screen.
6. **Definitions:** "billable" is whatever the project's rules say; when a project has no rules,
   Closebook applies documented heuristics and *says so* on every row, so nothing is silently
   guessed into an invoice.

---

## 6. Submission checklist

- [ ] Installation link (Sharing distribution) tested from a clean browser profile
- [ ] Demo video < 5:00, public on YouTube, app visibly running, no third-party music or logos
- [ ] Category: Apps for Business Teams
- [ ] Bonus: Best app with Atlassian MCP
- [ ] Repository / code link (MIT) or a zip of this folder
- [ ] `skill.md` linked as the open-source agent skill
- [ ] All text in English (this file and the README are English)
- [ ] Submission before **2026-12-23 05:00 KST** (2026-12-22 12:00 PST)
