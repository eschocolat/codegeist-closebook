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
| **Technological implementation** | Real Jira integration with paginated enhanced search and bounded per-issue worklog reads; a rule engine with documented precedence and provenance; timezone/DST-correct period maths; KVS ledger with prefix pagination; 113 automated tests including an action → service → fake-Jira → KVS integration suite, a worklog-boundary suite that asserts the half-open period against Jira's exclusive `startedAfter`/`startedBefore`, and a manifest contract test against `@forge/manifest`'s schema. No hard-coded demo path: every figure is derived from the site's data and the project's rules. |
| **Design** | UI Kit 2 (native rendering) four-screen flow: Overview (KPI tiles, budget bar, hours-by-week chart, sortable issue table with inline "Mark billed"), Unbilled work, Billing rules (every field explained), Client update (read-only draft + copy). Empty, partial and error states all say what to do next; nothing shows a fake zero when a rate is missing. |
| **Potential impact** | The target is a 2–10 person studio that loses half a day a month to billing and cannot answer "what is still unbilled". Closebook removes the spreadsheet step, makes the billing split explainable to a client, and puts the same answers into the assistant the team already uses. |
| **Innovation** | Billing is treated as *provable state* (rules + ledger + provenance), not as a generated summary: the agent gets tools, and the numbers stay deterministic. The MCP surface is designed for the question agents actually get asked ("what should we invoice?"), not a generic Jira search. |
| **Presentation** | The demo runs the full loop in under five minutes on a real Jira site: install → panel with real worklogs → one rule change that moves 3 hours from "needs review" into the invoice → mark billed → client draft → the MCP tool contract read from the manifest. Script below. |

---

## 4. Five-minute demo script

Recording notes: 1440×900, browser zoom 100%, no third-party logos or music, English UI, captions
optional. Record the *working* app — the rules require footage of the app actually running.

**Scope of this video.** The deployed app also carries a `rovo:mcp` server with the four tools
described in §2. Rovo is not enabled in the recording workspace (Atlassian turn it on only for
organizations on a verified business domain), so the video demonstrates the four Closebook screens
and then explains the tool contract from `manifest.yml` instead of showing a live Rovo chat.
Everything else is real: every figure on screen is computed from the Jira site's own worklogs.

### Pre-recording checklist

- [ ] `forge deploy -e production` finished (v2.3.0 at the time of recording), installation
      `Up-to-date`, and the **Sharing** install link still opens the "Get app" page — verified
      after the last deploy, so no new link is needed.
- [ ] Demo site `closebook-demo.atlassian.net`, project `KAN`: KAN-4 11 h `billable` + `Delivery`,
      KAN-5 10 h `billable` + `Delivery`, KAN-6 5.5 h `billable` + `Delivery` **already marked
      billed**, KAN-7 4.5 h `internal`, KAN-8 3 h labelled **`workshop`** and matching no rule yet.
- [ ] **Billing rules**: `USD`, `Asia/Seoul`, hourly rate 150, cost rate 60, budget 60 h, billable
      labels `billable`, internal labels `internal`, billable components `Delivery`, heuristics on.
- [ ] Overview starts at: logged **34 h** (5 issues · 1 person), billable **26.5 h / 77.9 %** with
      "4 by rule · 0 by heuristic · 1 needs review", unbilled **21 h / 2 issues / $3,150**, budget
      **44.2 %** (33.5 h left, projected 80.5 %), margin **$1,935 / 48.7 %**.
- [ ] `manifest.yml` open in a second tab, scrolled to the `rovo:mcp:` block (for 4:05).
- [ ] Jira sidebar collapsed, notifications off, browser extensions hidden.

### Script (timestamps approximate)

**0:00 – 0:20 — The problem.**
Title card or talking head over the Jira project: *"Every studio bills at the end of the month.
Someone opens Jira, guesses which tickets the client pays for, copies the hours into a spreadsheet,
and hopes nothing was missed. Closebook does that inside Jira — from the worklogs that are already
there."*

**0:20 – 0:40 — Where the app lives.**
Project `KAN` → **Apps** → **Closebook**. *"Closebook lives in the project's Apps menu — one click
and the whole month is on screen."* Optional five-second cut-in of the Sharing install link:
*"It installs from a single link; no external server and no data leaves Atlassian."*

**0:40 – 2:05 — The panel.**
Overview. Read the tiles in order: *"34 hours of worklogs, already in Jira. 26.5 hours are billable
— four issues matched a rule, none had to be guessed, and one could not be decided, so it is
flagged instead."* Point at unbilled **21 h / $3,150** — *"the money still on the table"* — then the
budget bar *"44 % of the agreed budget, pacing to 80 % by month end"*, and margin
*"revenue minus the loaded cost of the hours we actually spent"*. Scroll to the issue table and read
one reason out loud: KAN-4 `Billable · label billable`, KAN-6 `Billed`, KAN-8
`Needs review · no rule matched`. *"Every row says why it was classified. Nothing is a black box."*
Click **Last month** (empty state: `No worklogs in this period.`) and back to **This month**:
*"Every number is scoped to the period you pick, and an empty month says so instead of showing a
fake zero."*

**2:05 – 3:00 — Rules change the answer.**
**Billing rules**: sweep the fields once (rate 150, cost 60, budget 60 h, labels, components,
heuristics toggle). *"Billing is a decision the team makes once."* Append `, workshop` to
**Billable labels** → **Save rules** → **Rules saved**. Back to **Overview**: billable
**29.5 h / 86.8 %**, "5 by rule · 0 by heuristic · **0 needs review**", unbilled
**24 h / 3 issues / $3,600**, KAN-8 now `Billable · label workshop` **$450**. *"Same worklogs, same
engine: the workshop issue is billable now, the review queue is empty, and 450 dollars appeared in
unbilled work."*

**3:00 – 3:40 — Unbilled work.**
**Unbilled work**: `3 issues · 24 h of billable work · $3,600 at the configured rate`. Click
**Mark billed** on KAN-4 → the list drops to `2 issues · 13 h · $1,950`. *"One click puts it on the
invoice. Closebook keeps its own ledger — it never writes a label or a comment to the Jira issue,
and a mistake can be reopened from the rules screen."*

**3:40 – 4:05 — Client update.**
**Client update**: the draft is already written from the same figures — hours by issue, budget used,
internal hours not billed, hours still under review. *"No language model writes a figure; the draft
is Markdown, so it goes straight into an email."* (Do not click **Copy Markdown** on camera: the
Jira iframe blocks the clipboard and opens a manual-copy panel instead.)

**4:05 – 4:45 — The MCP surface (architecture, not a live Rovo chat).**
Switch to `manifest.yml`. *"The same four calculations are exposed as an Atlassian MCP server: one
`rovo:mcp` module with four tools — `get_billing_summary`, `list_unbilled_work`,
`draft_client_update`, `explain_budget_variance`. Each tool runs the same rule engine and the same
period maths as this panel, so an agent in Rovo Studio, or any MCP client, gets identical numbers
and only decides how to phrase them."* *"I am not demonstrating that in this video — Rovo is not
enabled in this personal workspace, so the tool list and the chat are not available to show live."*

**4:45 – 5:00 — Close.**
Back on the panel: *"Closebook: month-end billing inside Jira — the hours, the rules, the budget and
the client update in one place. MIT licensed, no external servers, installs in one click."*

---

## 5. Reviewer instructions (paste into the submission)

1. **Install:** open the installation link, choose your Jira site, approve the three scopes
   (`read:jira-work`, `read:jira-user`, `storage:app`). Nothing else is required.
2. **See it:** open any Jira project with worklogs → **Apps** → **Closebook**. With no worklogs in
   the selected month the panel shows an empty state instead of failing.
3. **Configure:** **Billing rules** → set an hourly rate, a cost rate and a budget in hours, and
   list the labels or components your project uses for client work. Save; the Overview updates.
   Append a label that only a few issues carry to *Billable labels* to watch the review queue and
   the unbilled total move in one step.
4. **Use the tools in Rovo (if Rovo is enabled on your site):** Rovo → **Create agent** →
   **Add tools** → **Connected apps** → **Closebook** → add the four tools → publish → ask
   *"what should we invoice this month?"* Rovo has to be enabled for the site first; Atlassian
   only enable it for organizations on a verified business domain, so a personal-email site will
   not show the tool list. The four actions can also be inspected and run from the app's own
   console (Developer console → your app → **Actions**).
5. **Use the tools from an external MCP client:** Atlassian Administration → **Apps** → **Sites** →
   your site → **Connected apps** → enable Closebook's tools → connect a client to
   `https://mcp.atlassian.com/forge/<appId>` and approve the OAuth consent screen. (Same Rovo/
   connected-apps prerequisite as step 4.)
6. **Definitions:** "billable" is whatever the project's rules say; when a project has no rules,
   Closebook applies documented heuristics and *says so* on every row, so nothing is silently
   guessed into an invoice.

---

## 6. Submission checklist

- [ ] Installation link (Sharing distribution) tested from a clean browser profile — the same
      signature link stays valid across production deploys (checked 2026-12-17 after v2.3.0)
- [ ] Demo video < 5:00, public on YouTube, app visibly running, no third-party music or logos
- [ ] Category: Apps for Business Teams
- [ ] Bonus category: Best app with Atlassian MCP — claimed on the strength of the `rovo:mcp`
      module and the four `action` modules; the video explains the contract from `manifest.yml`
      because Rovo cannot be enabled on the recording workspace. If the bonus criteria are read as
      "must show a live Rovo call", drop this checkbox rather than the main submission.
- [ ] Repository / code link (MIT) or a zip of this folder
- [ ] `skill.md` linked as the open-source agent skill
- [ ] All text in English (this file and the README are English)
- [ ] Submission before **2026-12-23 05:00 KST** (2026-12-22 12:00 PST)
