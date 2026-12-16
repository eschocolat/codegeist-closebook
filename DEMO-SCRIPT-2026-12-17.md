# Closebook 5분 데모 — 녹화 대본 (Rovo 라이브 시연 제외)

Codegeist 2026 Devpost 제출 영상용. 2026-12-17 기준 실제 배포본(v2.3.0)과 실제 데모 사이트 숫자로 검증한 대본입니다.

- 사이트: `https://closebook-demo.atlassian.net` · 프로젝트 **KAN ("Closebook Demo")**
- 패널 URL (녹화 시작 화면):
  `https://closebook-demo.atlassian.net/jira/software/projects/KAN/apps/5670d2e0-f5a8-4473-9c55-c8cea0af9432/2ce56ecb-0fb4-4f72-964e-53cfdb5584bf`
- 앱: Closebook production v2.3.0 · 설치 ID `7b2a3ef4-57bb-43ff-b2c9-96eb88ddc49d`
- 말하는 언어: 영어(내레이션) — 앱 UI가 영어라 영상도 영어로 맞추는 편이 자연스럽습니다. 아래 `"..."` 를 그대로 읽으면 됩니다.

---

## 0. 녹화 5분 전 체크 (모두 실제 화면에서 확인한 값)

- [ ] 패널 URL을 열고 Overview가 뜨는지 확인
- [ ] **Billing rules**: Currency `USD` · Timezone `Asia/Seoul` · Hourly rate `150` · Cost rate `60` ·
      Budget hours `60` · Unbilled lookback `45` · Billable labels `billable` · Internal labels `internal` ·
      Billable components `Delivery` · **Use heuristic labels 체크됨**
- [ ] **Unbilled work**: 2개 (KAN-4 11 h · KAN-5 10 h) — 방금 녹화 전에 아무것도 Mark billed 하지 않은 상태
- [ ] **KAN-8에 `workshop` 라벨**이 붙어 있음 (Jira에서 KAN-8 열어 Labels 확인). 이 라벨은 아직 규칙에 없어서
      KAN-8은 여전히 "Needs review"로 보여야 정상
- [ ] 창 크기 1440×900, 브라우저 줌 100%, Jira 왼쪽 사이드바는 `Collapse sidebar`로 접어 본문을 넓히기
- [ ] 두 번째 탭: `manifest.yml`을 연 에디터 (4:15 구간에서 `rovo:mcp` 블록을 보여 줄 화면)
- [ ] 알림·메신저 알림 끄기, 브라우저 확장 아이콘 숨기기

### 시작 화면 숫자 (2026-12-01 → 2026-12-31)

| 타일 | 값 |
| --- | --- |
| Logged | **34 h** · 5 issues · 1 person |
| Billable | **26.5 h** · 77.9% of logged time · 4 by rule · 0 by heuristic · **1 needs review** |
| Not invoiced yet | **21 h** · 2 issues · **$3,150.00** |
| Budget used (60 h) | **44.2%** · 33.5 h left · projected 80.5% |
| Margin | **$1,935.00** · 48.7% on $3,975.00 billable |

경고 2건: `unclassified work` 3 h on 1 issue / `unbilled work` 2 billable issues (21 h).
주별: Week 1 청구 8 · 내부 2 · 검토 1 / Week 2 청구 15 / Week 3 청구 3.5 · 내부 2.5 · 검토 2.
이슈 표: KAN-4 11 h $1,650 (Billable · label billable) · KAN-5 10 h $1,500 (같음) ·
KAN-6 5.5 h $825 (**Billed**) · KAN-7 4.5 h $0 (Internal · label internal) · KAN-8 3 h $0 (**Needs review · no rule matched**).

---

## 1. 녹화 타임라인 (총 4:45 ~ 4:55)

### 0:00 – 0:20 · 문제 (패널 위에 클로즈업, 말로만)
> "Every studio bills at the end of the month. Someone opens Jira, guesses which tickets the client pays for, copies the hours into a spreadsheet, and hopes nothing was missed. Closebook does that inside Jira — from the worklogs that are already there."

### 0:20 – 0:40 · 앱 위치 (Jira 왼쪽 메뉴 → 프로젝트 KAN → Apps → Closebook)
> "This is a Jira project called Closebook Demo. Closebook lives in the project's Apps menu — one click, and the whole month is on screen."

(선택) 설치 페이지(`work/closebook-demo/install-link.txt`의 Sharing 링크)를 5초만 보여 주고 싶다면 여기서 컷인.
> "It installs from a single Sharing link; no external server, no data leaves Atlassian."

### 0:40 – 2:05 · Overview (핵심 장면, 가장 길게)
1. `Logged 34 h · 5 issues · 1 person` — "One month of worklogs, 34 hours, already in Jira."
2. `Billable 26.5 h · 77.9% · 4 by rule · 0 by heuristic · 1 needs review`
   > "Closebook decides what is billable from rules the team sets once. Four issues matched a rule — and one could not be decided, so it is flagged, not guessed."
3. `Not invoiced yet 21 h · 2 issues · $3,150.00` — "The money that is still on the table."
4. Budget bar `26.5 h of 60 h billable` — "44 percent of the agreed budget, pacing to 80 percent by month end."
5. `Margin $1,935.00 · 48.7%` — "Revenue minus the loaded cost of the hours we actually spent."
6. 아래로 스크롤 → 이슈 표. KAN-4의 `Billable · label billable`을 마우스로 짚으며
   > "Every row says why it was classified — a label, a component, or 'no rule matched'. Nothing is a black box."
   KAN-6의 `Billed` 짚기 — "This one is already on an invoice."
7. `Last month` 클릭 → `No worklogs in this period.` → 바로 `This month` 클릭
   > "Every number is scoped to the period you pick — and an empty month says so instead of showing a fake zero."

### 2:05 – 3:00 · Billing rules (규칙이 답을 바꾼다)
1. `Billing rules` 탭. 필드를 위→아래로 천천히 훑기 (rate 150, cost 60, budget 60 h, labels, components, heuristics 체크).
   > "Billing is a decision the team makes once: here are the rates, the budget, and the labels that mean 'the client pays for this'."
2. **Billable labels** 칸 끝에 `, workshop` 입력 → `Save rules` → `Rules saved` 확인
   > "Our workshop hours were never billed because nobody labelled them as billable. One rule fixes that."
3. `Overview`로 돌아와서 **29.5 h**와 **0 needs review**, **Not invoiced yet 24 h / 3 issues / $3,600** 를 짚기
   > "Same worklogs, same rules engine — the workshop issue is now billable, the review queue is empty, and 450 dollars appeared in unbilled work."

### 3:00 – 3:40 · Unbilled work (돈이 새는 곳)
1. `Unbilled work` 탭: `3 issues · 24 h of billable work · $3,600.00 at the configured rate`
   > "This is the question that loses money: what have we not invoiced yet?"
2. KAN-4 행의 `Mark billed` 클릭 → 목록이 `2 issues · 13 h · $1,950.00` 로 줄어드는 것 보여 주기
   > "One click puts it on the invoice. Closebook keeps its own ledger — it never writes a label or a comment to the Jira issue."
3. 아래 안내 문구 짚기
   > "And it is reversible: if we billed by mistake, we reopen it from the rules screen."

### 3:40 – 4:15 · Client update (초안)
1. `Client update` 탭 → 초안이 한 화면에 다 들어오게 스크롤
   > "The client update is written from the same numbers — hours by issue, budget used, what is internal and not billed, what is still under review. No language model writes a figure."
   > "It is plain Markdown, so it goes straight into an email and the month is closed."

> `Copy Markdown`은 **영상에서 누르지 마세요.** Jira 화면 안에서는 클립보드가 막혀 있어서
> "The clipboard is not available in this context" 안내 창이 뜹니다(실제로 확인함). 초안이 보이는 것만으로 충분합니다.

### 4:15 – 4:45 · MCP 아키텍처 (라이브 시연 대신 설명)
에디터 탭으로 전환, `manifest.yml`의 `rovo:mcp:` 블록과 그 아래 `action:` 4개를 보여 주기.
> "The same four calculations are exposed as an Atlassian MCP server. The manifest declares one `rovo:mcp` module with four tools: get_billing_summary, list_unbilled_work, draft_client_update, explain_budget_variance. Each tool runs the same rule engine and the same period maths as this panel — so an agent in Rovo Studio, or any MCP client, gets identical numbers and only decides how to phrase them."
>
> "I am not demoing that in this video: Rovo is not enabled in this personal workspace, so the tool list and the chat are not available to show live. The tools are part of the app you can install."

### 4:45 – 5:00 · 마무리 (Overview 화면으로 복귀)
> "Closebook: month-end billing inside Jira — the hours, the rules, the budget and the client update in one place, deterministic where it has to be, and agent-ready where it matters. MIT licensed, installs in one click."

---

## 2. 규칙 변경 후 숫자 (2:05 구간에서 화면에 실제로 나오는 값)

| 타일 | 값 |
| --- | --- |
| Logged | 34 h · 5 issues · 1 person |
| Billable | **29.5 h** · 86.8% · **5 by rule · 0 by heuristic · 0 needs review** |
| Not invoiced yet | **24 h** · **3 issues** · **$3,600.00** |
| Budget used | **49.2%** · 30.5 h left · projected 89.6% |
| Margin | **$2,385.00** · 53.9% on $4,425.00 billable |

경고는 `unbilled work` 1건으로 줄고(3 issues · 24 h), KAN-8 행이 `Billable · label workshop` · **$450.00** 로 바뀝니다.
Unbilled 목록은 KAN-4(11 h) · KAN-5(10 h) · KAN-8(3 h) 3건 → KAN-4를 Mark billed 하면 2건 · 13 h · $1,950.00.
Client update 초안도 같은 값으로 바뀝니다: "We tracked 34 h on the project, of which 29.5 h is billable." · `29.5 h of 60 h used (49.2%), 30.5 h left` · `Value of billable work this period: $4,425.00`.

---

## 3. 촬영 후 리셋 (재촬영·재방문 대비, 30초)

1. `Billing rules` → **Billable labels**를 다시 `billable` 로 (`, workshop` 삭제) → `Save rules`
2. 같은 화면 아래 **Reopen work that was marked as billed by mistake** 칸에 Mark billed 했던 이슈 키(예: `KAN-4`) 입력 → `Reopen`
3. `Overview`에서 위 §0 표의 시작 숫자(34 h / 26.5 h / 21 h / $3,150 / 44.2%)로 돌아왔는지 확인

> KAN-8의 `workshop` 라벨은 지우지 마세요. 다음 촬영의 "규칙 한 줄로 청구된다" 장면이 이 라벨에 걸려 있습니다.

## 4. 녹화 중 하지 말 것

- Rovo / Studio / MCP 클라이언트 탭을 열지 않기 (이 조직은 Rovo가 꺼져 있어 빈 화면이 나옵니다)
- `Mark all as billed`, `Regenerate` 연타 금지 (상태가 한 번에 바뀝니다)
- KAN-7(내부 4.5 h)의 라벨을 건드리지 말 것 — "internal work is not billed" 설명의 근거입니다
