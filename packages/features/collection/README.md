# @uma/feature-collection — 보유 관리 (COL, T02)

메뉴 "보유"(`#/collection/cards`, `#/collection/supports`). 육성 우마무스메 의상별·캐릭터별 보유 체크, SSR 서포트 보유·돌파(0~4, 미입력), 검색(공백 무시·초성·일본어·영어·id·별칭), 필터(유형·등급·보유·돌파), 통계(보유·풀돌·미입력).

| 밝게                              | 어둡게                           |
| --------------------------------- | -------------------------------- |
| ![](docs/cards-light.png)         | ![](docs/cards-dark.png)         |
| ![](docs/supports-1440-light.png) | ![](docs/supports-1440-dark.png) |
| ![](docs/backup-1440-light.png)   | ![](docs/backup-1440-dark.png)   |

폰(390): ![](docs/supports-390-light.png) ![](docs/supports-390-dark.png) ![](docs/backup-390-light.png) ![](docs/backup-390-dark.png)

## 다른 기능이 쓰는 것

```ts
import { ownership } from '@uma/feature-collection/selectors'; // 읽기 전용(DOM-07)

ownership.hasCard('100101'); // 육성 카드 보유
ownership.hasSupport('30001'); // 한국에 나온 R·SR은 true(안 나온 것은 false), SSR은 체크한 것만
ownership.supportLB('30001'); // 미보유 undefined, 미입력 null, 나온 R·SR은 4(풀돌 가정)
ownership.level('30001'); // 계산용 레벨 상한(SSR 미입력은 0돌 레벨). 데이터를 불러오기 전에는 undefined
ownership.all(); // { cards: Set, ssr: Map<id, LimitBreak> } — SSR만 들어 있다
ownership.ready.value; // 저장된 보유 목록과 카탈로그를 모두 불러왔는지

// 카드 별명(COL-05, 순수 함수): Picker keywords에 더한다
import { cardAliases } from '@uma/feature-collection/selectors';
const keywords = [c.nameJa, c.id, ...cardAliases(c.id)]; // '수스즈' → 100202
```

시그널을 읽으므로 `computed`나 컴포넌트 안에서 부르면 보유가 바뀔 때 다시 계산된다. 나온 R·SR인지는 오늘 날짜(KST)와 한국 일정 보정을 따르므로, 둘이 바뀔 때도 다시 계산된다.

보유를 바꾸려면 intent를 보낸다(사진·화면 인식):

```ts
await intents.send('collection.applyOwnership', {
  cards: ['100101'],
  supports: [{ id: '30001', limitBreak: 2 }],
});
// → { added, changed }. 합집합(지우지 않음), 돌파는 큰 값, null은 "모름"(보유 중이면 기존 값 유지, 새 카드는 미입력)
```

## 구조

| 파일                                                  | 내용                                                                                    |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `store.ts`                                            | store `collection` v1: `{ ownedCards, ownedSupports: { id, limitBreak }[] }`(SSR만)     |
| `ownership.ts`                                        | 순수 규칙: 레벨, 보유 수정, applyOwnership 병합, 필터, 통계(테스트 `ownership.test.ts`) |
| `assumed.ts`                                          | 체크하지 않아도 보유로 치는 R·SR인지(출시 판정)                                         |
| `search.ts`                                           | 검색 대상·별칭(테스트 `search.test.ts`)                                                 |
| `actions.ts`                                          | 쓰기(한 줄로 세워 겹쳐 쓰기 방지), intent 처리기                                        |
| `data.ts`                                             | 카탈로그·돌파 레벨표 지연 로딩                                                          |
| `selectors.ts`                                        | 공개 selector                                                                           |
| `CollectionPage.tsx`, `messages.ts`, `collection.css` | 화면                                                                                    |

백업: `storeBackupSlice`(영역 이름 "보유 목록"). ZIP 내보내기·가져오기는 설정 화면의 백업 섹션(`@uma/feature-shell`)에 있다.
