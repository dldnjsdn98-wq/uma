/** 인벤 수집 결과 타입(순환 import를 피하려고 분리) */
import type { TrainingEvent } from '@uma/schema/data';
import type { JpLinkMethod } from './normalize';

export interface KrOwnerEvents {
  ownerId: string;
  invenName: string;
  /** 서포트 유형(인벤 data-type), 육성마는 null */
  invenType: number | null;
  commonEventIds: string[];
  events: TrainingEvent[];
  /** 파일 전체보다 나중에 더한 주인의 확인일. 없으면 파일의 확인일 */
  checkedAt?: string;
}

export interface KrEventsSource {
  schemaVersion: 1;
  kind: 'chara' | 'support' | 'common';
  source: { name: string; url: string; checkedAt: string };
  attribution: { text: string; url: string; checkedAt: string };
  items: KrOwnerEvents[];
}

export interface JpFixStats {
  /** jpRef 연결 방법별 개수 */
  linked: Record<JpLinkMethod, number>;
  /** 일본어 이벤트에서 채운 힌트 수 */
  filledHints: number;
  /** 카탈로그 이름으로 id를 찾은 힌트 수 */
  resolvedNames: number;
}

export interface NormalizedInven {
  chara: KrOwnerEvents[];
  support: KrOwnerEvents[];
  common: KrOwnerEvents;
  variants: string[];
  jp: JpFixStats;
  /** 상세 API에 없고 검색 결과에만 있어 보충한 이벤트("s30257 무인도발, 미래행") */
  searchFilled: string[];
}
