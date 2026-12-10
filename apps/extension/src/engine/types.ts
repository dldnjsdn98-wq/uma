/** 인벤 친구 목록이 인자 줄(li)에 붙이는 분류 클래스 */
export const INVEN_KINDS = ['st', 'ap', 'or-sk', 'co-sk', 'ga', 'sc', 'ot-sk'] as const;
export type InvenKind = (typeof INVEN_KINDS)[number];

/** 흰인자로 세는 인벤 분류(공통 스킬·경기·기타 인자·시나리오) */
export const WHITE_KINDS: ReadonlySet<InvenKind> = new Set(['co-sk', 'ga', 'sc', 'ot-sk']);

export interface FactorRow {
  name: string;
  /** 비교용 정규화 이름(@uma/core normalizeText) */
  key: string;
  kind: InvenKind;
  /** 대표 개체의 별(0~3). 표시가 없으면 null */
  main: number | null;
  /** 대표+부모 별 합계(인벤 "전체", 0~9). 표시가 없으면 null */
  total: number | null;
}

export interface Portrait {
  name: string | null;
  /** static.inven.co.kr 초상화 주소(검증된 것만). 없으면 null */
  src: string | null;
  g1Wins: number | null;
}

export interface FriendRecord {
  /** 인벤 게시물 번호(data-article-idx) */
  id: string;
  /** 인벤 표시일(KST, YYYY-MM-DD). 형식이 다르면 null */
  date: string | null;
  main: Portrait;
  parents: [Portrait, Portrait];
  supports: string[];
  factors: FactorRow[];
}

export type CountScope = 'main' | 'total';
export type G1Scope = 'main' | 'each';
