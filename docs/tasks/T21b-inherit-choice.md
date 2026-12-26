# T21b 계승 인자 선택 추천

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 1단계(계산·설정·카드) | T21, T06, T08, T15 | TRN-16 | `feat/t21-inherit-choice` |

## 목표

우마플랜의 계승 인자 선택 화면에서 두 후보 가운데 나은 쪽을 버블이 하나 추천한다.

## 나누기

| 단계 | 담당 | 할 일 | 언제 |
|---|---|---|---|
| 1 | T21 | 비교 계산(순수 함수), 설정 `우마플랜 구독 중`, 카드 | 지금 |
| 2 | T03 | 선택 화면 인식, `packages/schema` 사건 추가(**계약 변경**) | 두 후보가 보이는 캡처를 받은 뒤 |
| 3 | T21 | 2의 사건을 카드에 잇고 설정을 보이기 | 2 뒤 |

## 1단계 계약(제안)

`packages/domain/src/training-advice/inherit.ts`. 이름은 만들면서 바꿔도 된다.

```ts
/** 후보 하나에서 읽은 것. 못 읽은 줄이 있으면 unread */
interface InheritOffer {
  stats: Partial<Record<StatName, number | null>>;
  aptitudes: readonly { kind: 거리·마장·각질 가운데 하나; up: number }[];
  hints: readonly { skillId: string; levels: number | null }[];
  unread: boolean;
}
/** 두 후보 → 추천, 이유, 후보마다 나은 점. 근거가 모자라면 pick이 null이고 까닭을 준다 */
function compareOffers(input: AdviceInput, offers: readonly [InheritOffer, InheritOffer]): InheritAdvice;
```

- 화면에 실제로 무엇이 나오는지 아직 모른다. 적성과 스탯이 나오지 않을 수도 있으므로 없는 값은 비교에서 뺀다.
- 이미 배운 스킬, 상위 단계를 배운 스킬, 힌트 Lv이 최대인 스킬은 세지 않는다. 있는 함수(`missingHints`, `hintRows`)를 쓴다.
- 지금 적성은 읽지 않는다. 육성마 카드의 적성에는 시작할 때의 적인자가 빠져 있으므로, 카드의 적성만으로 '이미 충분하다'고 말하지 않는다.

## 지킬 것

- 캡처가 없는 동안에는 설정과 카드를 앱에 보이지 않는다. 눌러도 아무 일이 없는 설정을 내보내지 않는다. 한 상수로 켜고 끈다.
- 기존 추천(TRN-13, TRN-15)의 결과는 바뀌지 않는다.
- 2단계에서는 고르지 않은 후보의 힌트가 받은 힌트로 적히지 않는지 시험한다. 지금의 계승 힌트 인식(`training-inherit.ts`)이 이 화면을 결과 창으로 보지 않아야 한다.

## 완료 기준(1단계)

- 본육성과 인자작의 순서, 모두 같음, 못 읽은 줄, 이미 받은 힌트를 시험한다.
- 이유가 40자를 넘지 않는다.
- 폭 390의 버블 패널에서 카드가 넘치지 않는다(시험용 값으로 라이트·다크 캡처).

## 결정 기록
