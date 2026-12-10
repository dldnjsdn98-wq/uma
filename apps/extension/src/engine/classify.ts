import { normalizeText } from '@uma/core';
import type { FactorCatalogFile } from '@uma/schema/data';
import type { InvenKind } from './types.ts';

/** 인벤 분류 이름(인벤 화면 표기) */
export const INVEN_KIND_LABEL: Record<InvenKind, string> = {
  st: '스테이터스',
  ap: '적성',
  'or-sk': '고유 스킬',
  'co-sk': '공통 스킬',
  ga: '경기',
  sc: '시나리오',
  'ot-sk': '기타 인자',
};

/** 인자 색(정보 표시용, @uma/ui Chip factor) */
export const INVEN_KIND_COLOR: Record<InvenKind, 'blue' | 'red' | 'green' | 'white'> = {
  st: 'blue',
  ap: 'red',
  'or-sk': 'green',
  'co-sk': 'white',
  ga: 'white',
  sc: 'white',
  'ot-sk': 'white',
};

export type FactorClassifier = (name: string, kind: InvenKind) => string;

/**
 * 인자 분류 사전(T01 factor-catalog.json)으로 세부 분류를 붙인다.
 * 인벤 분류가 우선이고, 사전은 기타 인자(히든·각성·유전자)와 시나리오를 나누는 데만 쓴다.
 * 사전에 없으면 인벤 분류 이름을 그대로 쓴다.
 */
export function createClassifier(catalog: Pick<FactorCatalogFile, 'items'>): FactorClassifier {
  const byKey = new Map(catalog.items.map((it) => [normalizeText(it.name), it.category]));
  return (name, kind) => {
    if (kind === 'ot-sk' || kind === 'sc')
      return byKey.get(normalizeText(name)) ?? INVEN_KIND_LABEL[kind];
    return INVEN_KIND_LABEL[kind];
  };
}

/** 청인자·적인자 종류(인벤 표기). 필터 선택지로 쓴다. */
export const BLUE_FACTORS = ['스피드', '스태미나', '파워', '근성', '지능'] as const;
export const RED_FACTORS = [
  '잔디',
  '더트',
  '단거리',
  '마일',
  '중거리',
  '장거리',
  '도주',
  '선행',
  '선입',
  '추입',
] as const;
