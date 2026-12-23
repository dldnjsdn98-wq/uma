/** 흰 인자 출처와 겹침(FAC-12) 문구. 규칙은 ../messages.ts와 같다 */
import type { OverlapKind } from '@uma/domain/factors';
import type { OriginFilter } from './model.ts';

export const om = {
  origin: '출처',
  allOrigins: '모든 출처',
  kinds: {
    support: '편성',
    trainee: '육성마',
    scenario: '시나리오',
    inherit: '부모 계승',
    unknown: '모름',
  } satisfies Record<OriginFilter, string>,
  /** 칩 옆 배지(좁은 화면에서 인자 이름이 잘리지 않게 짧게) */
  badge: {
    support: '편성',
    trainee: '육성마',
    scenario: '시나리오',
    inherit: '계승',
    unknown: '모름',
  } satisfies Record<OriginFilter, string>,
  via: { hint: '힌트', event: '이벤트', innate: '초기', awakening: '각성' },
  route: (name: string, via: string) => `${name}(${via})`,
  inherited: (name: string) => `${name}(계승)`,
  hinted: '힌트를 받음',
  unknownCard: '알 수 없는 카드',
  unknownScenario: '시나리오',

  raising: '키운 정보',
  add: '키운 정보 넣기',
  edit: '고치기',
  scenario: '시나리오',
  trainee: '육성마',
  supports: '서포트',
  parents: '부모 개체',
  parent: (i: number) => `부모 ${i + 1}`,
  support: (i: number) => `서포트 ${i + 1}`,
  hints: (n: number) => `받은 힌트 ${n}개`,
  none: '없음',
  filled: (n: number, of: number) => `${n}/${of}`,
  loadDeck: '인자작 덱 불러오기',
  pick: '고르기',
  clearSlot: '칸 비우기',
  cancelPick: '닫기',
  noParents: '부모로 고를 다른 개체가 없어요',
  clearAll: '모두 비우기',
  save: '저장',
  saved: '키운 정보 저장됨',
  cleared: '키운 정보를 비웠어요',
  saveFailed: '저장하지 못했어요',
  loadFailed: '카드 데이터를 불러오지 못했어요',
  retry: '다시 시도',

  overlap: '본육성과 겹침',
  overlapHelp:
    '이 개체를 부모로 쓸 때 본육성에서도 얻을 수 있는 스킬이에요. 힌트, 이벤트, 계승은 확률이라 겹쳐도 못 얻을 수 있어요',
  missing: (parts: readonly string[]) => `없는 정보: ${parts.join(', ')}`,
  missingParts: {
    goal: '목표',
    runner: '목표의 주자',
    deck: '본육성 덱',
    grandparents: '키운 정보의 부모 개체',
  },
  noOverlap: '겹치거나 남길 인자가 없어요',
  col: { factor: '인자', overlap: '겹침', where: '본육성에서 얻는 곳' },
  overlapKinds: {
    covered: '빼도 됨',
    awakening: '각성하면 얻음',
    chance: '겹침',
    keep: '남기기',
    none: '',
  } satisfies Record<OverlapKind, string>,
};
