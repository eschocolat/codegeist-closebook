# Closebook 데모 사이트 상태 (2026-12-17 08:50 KST 기준)

Site: https://closebook-demo.atlassian.net · 스페이스/프로젝트 **KAN "Closebook Demo"**
앱: Closebook `ari:cloud:ecosystem::app/5670d2e0-f5a8-4473-9c55-c8cea0af9432`
production **v2.3.0** (deploy 2026-12-16T23:44:11Z = 12-17 08:44 KST) · 설치 ID `7b2a3ef4-57bb-43ff-b2c9-96eb88ddc49d` · 설치 상태 `Up-to-date`

## 1. 데모 데이터 (KAN 스페이스, 2026-12)

| 이슈 | 요약 | 라벨/컴포넌트 | 12월 워크로그 | 청구 분류 |
| --- | --- | --- | --- | --- |
| KAN-4 | Client API integration - invoices endpoints | `billable` · Delivery | 11h (12/2·4·8·11) | Billable (rule: label) |
| KAN-5 | Dashboard UI - invoice list and filters | `billable` · Delivery | 10h (12/3·9·12) | Billable (rule: label) |
| KAN-6 | Performance optimization - query caching | `billable` · Delivery | 5.5h (12/10·15·16) | Billable, **이미 Billed 처리** |
| KAN-7 | Tech debt cleanup and onboarding docs | `internal` | 4.5h (12/5·16) | Internal (rule: label) |
| KAN-8 | Weekly sync and infrastructure check | **`workshop`** | 3h (12/1·15) | **Needs review** (규칙에 workshop 없음) |

합계 **34h** — 청구 26.5h / 내부 4.5h / 미분류 3h. 워크로그 작성자는 전부 `Eschocolat`(구성원 1명)이라 "두 계정"은 불가.
KAN-8에 `workshop` 라벨을 **2026-12-17 08:35 KST에 추가**했다(REST API `PUT /rest/api/3/issue/KAN-8`, HTTP 204). 이 라벨 덕분에
"Billing rules에 `workshop` 한 줄 추가 → 3h가 청구로 바뀌는" 장면이 편집 없이 바로 녹화된다. 라벨은 지우지 말 것.
템플릿 이슈 KAN-1~3은 워크로그가 없어 패널 표에 나오지 않음.

## 2. Billing rules (저장 완료 · 녹화 시작 상태)

Currency `USD` · Timezone `Asia/Seoul` · Hourly rate `150` · Cost rate `60` · Budget hours `60` ·
Budget amount 비움 · Unbilled lookback `45` · Billable labels `billable` · Internal labels `internal` ·
Billable components `Delivery` · Heuristics **ON** · Reopen 대기 이슈 없음(KAN-4까지 원복 확인)

## 3. 현재 화면 숫자 — 실제 패널에서 확인 (2026-12-01 → 12-31)

**녹화 시작 상태**
- Logged **34h** (5 issues · **1 person**)
- Billable **26.5h** = 77.9% · **4 by rule · 0 by heuristic · 1 needs review**
- Not invoiced yet **21h** / 2 issues / **$3,150.00**
- Budget used **44.2%** (26.5 of 60h) · 33.5h left · projected 80.5%
- Margin **$1,935.00** = 48.7% on $3,975.00
- 경고 2건: unclassified work 3h on 1 issue / unbilled 2 issues (21h)
- Hours by week: W1 청구 8·내부 2·검토 1 / W2 청구 15 / W3 청구 3.5·내부 2.5·검토 2

**Billing rules에서 Billable labels에 `workshop`을 추가한 직후 (검증 완료)**
- Billable **29.5h** = 86.8% · **5 by rule · 0 by heuristic · 0 needs review**
- Not invoiced yet **24h** / **3 issues** / **$3,600.00** · KAN-8 = `Billable · label workshop` $450.00
- Budget used **49.2%** · 30.5h left · projected 89.6% · Margin **$2,385.00** = 53.9% on $4,425.00
- 경고는 unbilled 1건(3 issues · 24h)만 남음
- 이후 KAN-4(11h)를 Mark billed 하면 Unbilled는 2 issues · 13h · $1,950.00 (계산값, 룰·코드 경로 동일)
- 원복: Billable labels에서 `workshop` 삭제 + Save → 위 시작 숫자로 정확히 돌아옴(확인함)

## 4. 배포·검증 이력 (2026-12-17)

| 시각(KST) | 내용 |
| --- | --- |
| 08:31 | v2.1.0 — `src/backend/jira.ts` `startedAfter` 1ms 보정 배포 |
| 08:35 | KAN-8에 `workshop` 라벨 추가, 규칙 변경 시뮬레이션으로 숫자 검증 후 원복 |
| 08:41 | v2.2.0 — UI 복수형 수정(`1 people`→`1 person`, `1 issues`→`1 issue`) |
| 08:44 | v2.3.0 — Client update 하단 문구에서 "Ask Rovo…" 제거(rovo:mcp 도구 설명으로 교체) |

`forge install --upgrade`는 세 번 모두 `Site is already at the latest version` — 같은 major version(2) 안의 minor 배포는
사이트에 자동 반영된다. 각 단계 후 패널을 새로 열어 숫자가 그대로인 것과 새 문구가 뜨는 것을 확인했다.
테스트: `npm test` 113 passed (신규 `tests/jira.test.ts` 3건 포함) · `npm run typecheck` 통과 · `forge lint` No issues.

## 5. 스크린샷

- `downloads/closebook-demo-ready-2026-12-17.png` — Overview 전체(스크롤 이어붙임, **08:10 이전 상태**)
- `downloads/closebook-demo-unbilled-2026-12-17.png` · `closebook-demo-client-update-2026-12-17.png` · `closebook-demo-rules-2026-12-17.png`
- `browser/closebook-after-workshop-rule-2026-12-17-083515.png` — `workshop` 규칙 추가 직후 Overview(29.5h · 0 needs review)

> 위 downloads 스크린샷은 `1 people` → `1 person` 수정 전 화면이다. 녹화에는 영향 없음(현재 화면이 최신).

## 6. Sharing / 설치 링크

`work/closebook-demo/install-link.txt` 참고. **재배포 후에도 링크는 그대로 유효**하다(2026-12-17 08:47 KST에 직접 열어
"Closebook · By Eschocolat (Closebook) · Get app · This app is currently installed on at least one site" 확인).
Distribution = **Sharing with anyone (Jira)**, 설치 페이지 표시값: Company/Department `Closebook`,
지원 연락처 `contact@versoaside.com`, 개인정보처리방침 `https://github.com/eschocolat/codegeist-closebook#data-scopes-and-privacy`,
개인정보 저장 `No`. 시그니처가 앱 ID 기준이라 새 배포마다 링크를 다시 만들 필요는 없다(콘솔에서 재발급도 가능).

## 7. Rovo — 결정된 사항

이 조직은 `gmail.com` 계정으로 등록돼 Atlassian이 Rovo를 켜 주지 않는다("verified business domain" 필요).
`studio.atlassian.com` 빈 화면, Jira 상단 Ask Rovo 없음 → **Rovo 라이브 시연은 제외**하고, 5분 데모는
Overview → Billing rules(`workshop` 추가) → Unbilled → Client update → manifest의 `rovo:mcp` 4개 도구 설명으로 구성했다
(`DEMO-SCRIPT-2026-12-17.md`). 앱의 MCP 모듈 자체는 배포본에 그대로 들어 있으므로, Rovo가 켜진 사이트에 설치하면
그대로 동작한다.

## 8. 남은 것

- 녹화 (대본: `DEMO-SCRIPT-2026-12-17.md`, 재촬영 리셋 절차 포함)
- Devpost 제출: 마감 **2026-12-23 05:00 KST** (2026-12-22 12:00 PST), 카테고리 Apps for Business Teams
- Premium 30일 체험 `2027-01-16` 종료 전 해지/Free 전환 확인
