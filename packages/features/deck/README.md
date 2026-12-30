# @uma/feature-deck: 인자작 덱 + 목표 기반 자동 설계 (DECK, T07)

현재 목표(`@uma/feature-goal/selectors`의 `activeGoalProfile`)에서 흰 인자로 남길 핵심 스킬을 정하고, 보유·돌파(`@uma/feature-collection/selectors`의 `ownership`) 기준으로 서포트 6장(5장 보유 + 대여 1장)을 추천한다. 추천은 핵심 스킬을 가장 많이 챙기는 덱임을 보장한다(`bestDeck`). 계산은 `@uma/domain/deck`·`@uma/domain/support-perf`(순수 함수)에 있다.

- 화면 `#/deck`: 인자작 덱(챙기는 스킬 수, 추천 바꿔 보기, 카드 6장, [이 덱 쓰기], 자세한 것과 추천 조건은 아래 행) / 본육성 덱 / 비교(인자, 카드 성능)
- 받는 intent: `deck.designFor({ cardId, targetSkills? })` — 가계도의 '새로 육성할 개체'. targetSkills는 필수로 설계한다
- 받는 intent: `deck.wantSkills({ skillIds }) => { added, unknown }` — 완성 주자 분석(T20)의 [덱에서 카드 찾기]. 챙길 스킬(60개까지)에 더하고 덱 화면의 '챙길 스킬로 카드 찾기'를 펼친다
- 받는 intent: `deck.setFactorExcluded({ goalId, skillId, excluded })` — 인자 평가(T12)에서 고른, 그 목표의 인자작 덱에서만 뺄 스킬(FAC-12)
- 저장: `deck.state`(v5) — 인자작 대상, 계획, 성능 기준, 고정 카드, 본육성 덱, 덮어쓰기(필수·북마크·제외), 고정 카드에서 고를 이벤트 선택지, 목표별로 뺄 스킬, 목표별로 [이 덱 쓰기]로 고른 덱(`chosen`). 추천 결과는 저장하지 않는다. `deck.shown`(v2) — 화면에 마지막으로 보인 6장과 고를 이벤트 선택지(육성 도우미용, 백업 제외)
- 공략: 목표에 맞는 공략(`@uma/domain/guides` `guideTargetsFor`)에 스킬 우선순위가 있으면 덱 대상으로 먼저 쓰고, 40개에 모자란 만큼 목표 점수 순으로 채운다. 공략 데이터는 `client.guides()`로 읽는다(feature-guides import 없음)
- 확보율 리포트: `DECK_REPORT=1 pnpm vitest run tools/golden/test/deck-coverage.test.ts` → `docs/tasks/img/T07-coverage.md`

## 공개 selector(`@uma/feature-deck/selectors`)

- `deckSelection`: 저장된 인자작 대상(계획 카드 우선)·본육성 덱 6칸·인자작 덱 6칸(고른 덱 → 화면에 마지막으로 보인 추천 → 낡았으면 고정 칸만), 고를 이벤트 선택지 `eventChoices`(직접 정한 것 + 추천이 정한 것)(읽기 전용, 저장소를 읽기 전 null). 육성 도우미(T15)의 [불러오기]가 쓴다.
