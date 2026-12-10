/**
 * 기능 간 요청(intent) 목록. 기능끼리는 이 목록에 있는 요청으로만 주고받는다.
 * 소유: 총괄. 새 intent를 추가·변경하는 PR은 설명에 "계약 변경"을 적는다.
 *
 * 각 항목: { payload: 보내는 값; result: 돌려받는 값 }
 * 받는 쪽은 FeatureModule.intents에 처리기를 넣고, 보내는 쪽은 `@uma/runtime`의 `intents.send()`를 쓴다.
 */

/** 서포트 돌파: 0~4, 모르면 null(계산은 풀돌 취급) */
export type LimitBreak = 0 | 1 | 2 | 3 | 4 | null;

/** 보유 변경분(초안 — T02가 확정) */
export interface OwnershipDiff {
  cards?: { id: string; owned: boolean }[];
  supports?: { id: string; owned: boolean; limitBreak?: LimitBreak }[];
}

/** 화면 이동용 경로(해시 라우트). 예: '/factors' */
export type RoutePath = string;

export type IntentMap = {
  /** 목표 전환(미래 대회를 목표로). 받는 쪽: goal — T06 */
  'goal.setActive': { payload: { goalId: string }; result: void };
  /** 보유·돌파 반영. 받는 쪽: collection — T02 */
  'collection.applyOwnership': { payload: { diff: OwnershipDiff }; result: { applied: number } };
  /** 인자 개체 등록. 받는 쪽: factors — T12 (factors 형식은 T12가 확정) */
  'factors.addIndividual': {
    payload: { images?: Blob[]; factors?: unknown };
    result: { id: string };
  };
  /** 영수증 합치기로 넘기기. 받는 쪽: receipts — T11 */
  'receipts.openWithImages': { payload: { images: Blob[]; returnTo?: RoutePath }; result: void };
  /** 힌트 → 구입 후보. 받는 쪽: skill-budget — T13 (hints 형식은 T13이 확정) */
  'skillBudget.importCandidates': { payload: { hints: unknown[] }; result: void };
  /** 새로 육성할 개체의 인자작 덱 설계. 받는 쪽: deck — T07 (plan 형식은 T07이 확정) */
  'deck.designFor': { payload: { plan: unknown }; result: void };
  /** 사진 보유 등록으로 넘기기. 받는 쪽: import — T03 */
  'imports.openWithImages': { payload: { images: Blob[] }; result: void };

  /** 샘플: T00 계약 시연용(features/_example). 실제 기능은 쓰지 않는다. */
  '_example.echo': { payload: { text: string }; result: { text: string; at: string } };
};

export type IntentName = keyof IntentMap & string;
export type IntentPayload<K extends IntentName> = IntentMap[K]['payload'];
export type IntentResult<K extends IntentName> = IntentMap[K]['result'];
