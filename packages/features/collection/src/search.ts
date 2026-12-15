/**
 * 보유 화면 검색(COL-04): 한국어 이름·의상, 일본어 이름, 영어 이름, id, 별칭.
 * 정규화(NFKC·공백 무시)와 초성 검색은 `@uma/core`의 matchText가 맡는다.
 */
import { matchText } from '@uma/core';

/** 자주 쓰는 별명(뜻이 하나로 정해지는 의상만). 키는 카드 id. */
export const CARD_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '100202': ['수영복 스즈카', '수스즈'],
  '106601': ['터보'],
  '113301': ['크로노'],
  // 데이터(인벤) 표기는 "라인 크라프트". 흔한 다른 표기로도 찾게 한다
  '110901': ['라인 크래프트'],
  '110902': ['라인 크래프트'],
};

export interface Searchable {
  id: string;
  display: { name: string; title: string };
  nameJa: string;
  titleJa: string;
  /** 영어 이름(캐릭터) */
  nameEn?: string | null;
}

export function searchTargets(item: Searchable): string[] {
  const t = [item.display.name, item.display.title, item.nameJa, item.titleJa, item.id];
  if (item.nameEn) t.push(item.nameEn);
  const alias = CARD_ALIASES[item.id];
  if (alias) t.push(...alias);
  // "스페셜위크드리머"처럼 이름과 의상을 붙여 써도 찾는다
  t.push(`${item.display.name}${item.display.title}`);
  return t;
}

/** 질의에 맞는지. 빈 질의는 항상 맞는다. */
export function matchItem(query: string, item: Searchable): boolean {
  return matchText(query, searchTargets(item));
}
