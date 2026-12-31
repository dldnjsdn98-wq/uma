# @uma/feature-future — 미래시 계산기 (FUT, T14)

메뉴 "미래시"(`#/future`). 재화 수입·픽업 계획·가챠 기대값·이벤트 미래시를 한 화면에서 본다. 기준은 한국 서버(DOM-08).

맨 위는 탭이고 탭마다 제 제목이 있다. 계획의 제목은 다음 픽업에서 몇 연을 뽑을 수 있는지(`next-pickup.ts`)이고, 그 아래에 접는 보유 줄과 `계산 조건` 행(`StateRow`)이 있다.

| 탭              | 하위 경로                        | 내용                                                                                                                                                                                                                                             |
| --------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 계획            | `/future/plan`                   | 요약(수입·지출·최종 잔액), 코스 레일 타임라인, 쥬얼 잔액 그래프, 픽업 표(예상 보유·부족·확률). 행을 누르면 사용 계획 드로어. 아래에 접힌 시나리오 비교(패스·쥬얼팩·뽑지 않기·픽업 건너뛰기, `/future/scenarios`는 펼친 채로 연다)와 CSV 내보내기 |
| 일정            | `/future/events`                 | 한국 서버에 올 일정(일본 공지 + 시트), 목록·달력, 내 픽업과 겹침 강조, 대회는 [목표로 정하기]. 종류 고르기는 폰에서 접혀 있다                                                                                                                    |
| 계산: 기간 수입 | `/future/income`(`/future/calc`) | 시작·끝일(둘 다 포함) 수입원별 합계(시트 '기간 사료 계산기'), 분류(상시·PVP·이벤트·캠페인·과금) 열, 사용자 수입 추가                                                                                                                             |
| 계산: 기대값    | `/future/odds`                   | 목표 장수 → 필요 횟수 분포(정확 계산), 예산 달성 확률. [더 보기]에 두 픽업에 나누기, 몬테카를로 확인                                                                                                                                             |

- 픽업 대상 카드(빌드 때 시트 약칭에서 자동 매핑)의 보유·돌파는 `@uma/feature-collection/selectors`의 `ownership`에서 읽는다. 계획 드로어의 "보유 돌파"를 직접 넣으면 그 값이 우선이다.
- 보유 줄을 펴서 기준일·재화 4종을 바로 고친다(재화가 비어 있으면 펼친 채로 시작). 패키지 구매 일정(패키지·시작~끝·횟수, 여러 줄)은 [계산 조건] 드로어에서 넣는다(store `future.plan` v2, v1 전역 구매 여부는 마이그레이션).
- 일정 탭과 픽업 상세 '이 픽업 전 수입'은 이벤트 보상(쥬얼·티켓·조각)을 아이콘과 숫자로 보여 준다. 랭크표 보상은 '랭크 기준'.
- 픽업 드로어 위에 대상 카드 썸네일(미보유 흐림·서포트 돌파)과 메모를 보여 준다. 사용자 픽업에도 메모를 적는다.
- 가챠 계획은 진행 중 픽업도 남기고('진행 중' 배지), 일정 탭은 계획 픽업을 '픽업' 행으로 함께 보여 준다. 기간 수입 기본 구간은 오늘부터 30일.
- 기간 수입 상세 항목·픽업 드로어에서 데이터 값을 고치거나 숨기고, [계산 조건]의 '내가 바꾼 항목'에서 되돌린다(store `future.overrides`: hide·income·banner·editIncome·editBanner).
- 구매 일정 줄을 누르면 고칠 수 있다([저장]·[취소]). 쥬얼팩 30일 주기는 계획 기준일 다음 날부터 센다(`IncomeState.purchaseAnchor`).
- 현재 상태(랭크·구매 일정·월초 상점·기대값 모드)는 [계산 조건] 드로어에서 바꾼다.
- store: `future.plan`(single), `future.overrides`(keyed: 숨김·고치기·사용자 수입·사용자 픽업). 백업 slice `future`.
- 계산은 `@uma/domain/{income,gacha,future-plan}`, 화면 조립은 `src/model.ts`(순수, 테스트 `model.test.ts`).
- 화면은 탭(`*Tab.tsx`)이 상태를 갖고, 표(`PlanTable`)·드로어(`PlanDrawer`·`EventDrawer`)·달력(`EventCalendar`)·입력(`BannerForms`·`IncomeForms`)으로 나뉜다. 일정 행은 `event-rows.ts`(순수), 고치기 저장과 알림은 `override-actions.ts`가 맡는다. 저장 기록까지 보는 화면 테스트는 `screens.test.tsx`.
- 데이터는 `@uma/data`의 `futureIncome`·`futureBanners`·`futureEvents`·`futureOpinions`(드로어를 열 때)·`gachaRules`·`krJpOffset`만 읽는다(앱은 외부 사이트를 읽지 않음).

## 공개 selector (`@uma/feature-future/selectors`)

```ts
import { futureEvents } from '@uma/feature-future/selectors';
futureEvents.upcoming.value; // { event: FutureEvent, date, endDate, estimated }[] 시작일순(종료일을 알면 종료일 당일까지, 모르면 시작일까지)
futureEvents.competitions.value; // 그중 챔피언스 미팅·리그 오브 히어로스(GOAL 목표 후보)
```

## intent

- 보냄: `goal.setActive({ race: { kind, name, krDate, estimated, course, source } })` — goal 기능이 받을 때만(`intents.has`) 버튼이 보인다. `race` 형식은 T06이 확정한다.

## 화면

| 밝게                            | 어둡게                         |
| ------------------------------- | ------------------------------ |
| ![](docs/plan-light.png)        | ![](docs/plan-dark.png)        |
| ![](docs/state-light.png)       | ![](docs/state-dark.png)       |
| ![](docs/plan-drawer-light.png) | ![](docs/plan-drawer-dark.png) |
| ![](docs/income-light.png)      | ![](docs/income-dark.png)      |
| ![](docs/odds-light.png)        | ![](docs/odds-dark.png)        |
| ![](docs/events-light.png)      | ![](docs/events-dark.png)      |

<img src="docs/plan-phone.png" alt="폰 화면" width="280">
