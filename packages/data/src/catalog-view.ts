/**
 * 카탈로그 뷰모델: 카드·서포트·캐릭터를 한국어 우선 표시 이름과 서버 기준 날짜로 묶는다(순수 함수).
 */
import type {
  Card,
  CardsFile,
  Character,
  CharactersFile,
  KrJpOffsetModel,
  Support,
  SupportsFile,
} from '@uma/schema/data';
import {
  isVisible,
  makeKrEstimator,
  resolveKrDate,
  todayKst,
  type EstimateOptions,
  type ResolvedKrDate,
} from './server-date';

export interface Display {
  /** 한국어 이름(없으면 일본어) */
  name: string;
  /** 한국어 의상·카드명(없으면 일본어) */
  title: string;
  /** "이름 [의상]" */
  label: string;
  /** 한국어 이름·의상이 모두 확인되었는가 */
  localized: boolean;
}

export interface CardView extends Card {
  display: Display;
  release: ResolvedKrDate;
}
export interface SupportView extends Support {
  display: Display;
  release: ResolvedKrDate;
}
export interface CharacterView extends Character {
  displayName: string;
  cardIds: string[];
}

export interface VisibilityOptions {
  includeUpcoming: boolean;
  /** 기준일(KST). 기본: 오늘 */
  today?: string;
}

export interface CatalogView {
  cards: readonly CardView[];
  supports: readonly SupportView[];
  characters: readonly CharacterView[];
  card(id: string | number): CardView | undefined;
  support(id: string | number): SupportView | undefined;
  character(id: string | number): CharacterView | undefined;
  visibleCards(opts: VisibilityOptions): CardView[];
  visibleSupports(opts: VisibilityOptions): SupportView[];
}

function display(item: {
  name: string | null;
  title: string | null;
  nameJa: string;
  titleJa: string;
}): Display {
  const name = item.name ?? item.nameJa;
  const title = item.title ?? item.titleJa;
  return {
    name,
    title,
    label: `${name} ${title}`,
    localized: item.name !== null && item.title !== null,
  };
}

export function buildCatalogView(input: {
  cards: CardsFile;
  supports: SupportsFile;
  characters: CharactersFile;
  model?: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'> | null;
  estimate?: EstimateOptions;
}): CatalogView {
  const { model = null, estimate } = input;
  const estimator = model ? makeKrEstimator(model, estimate) : null;
  const cards: CardView[] = input.cards.items.map((c) => ({
    ...c,
    display: display(c),
    release: resolveKrDate(c.dates, estimator),
  }));
  const supports: SupportView[] = input.supports.items.map((s) => ({
    ...s,
    display: display(s),
    release: resolveKrDate(s.dates, estimator),
  }));
  const cardsByChar = new Map<string, string[]>();
  for (const c of cards) {
    const list = cardsByChar.get(c.characterId);
    if (list) list.push(c.id);
    else cardsByChar.set(c.characterId, [c.id]);
  }
  const characters: CharacterView[] = input.characters.items.map((ch) => ({
    ...ch,
    displayName: ch.name ?? ch.nameJa,
    cardIds: cardsByChar.get(ch.id) ?? [],
  }));
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const supportMap = new Map(supports.map((s) => [s.id, s]));
  const charMap = new Map(characters.map((c) => [c.id, c]));
  return {
    cards,
    supports,
    characters,
    card: (id) => cardMap.get(String(id)),
    support: (id) => supportMap.get(String(id)),
    character: (id) => charMap.get(String(id)),
    visibleCards: ({ includeUpcoming, today = todayKst() }) =>
      cards.filter((c) => isVisible(c.dates, includeUpcoming, today)),
    visibleSupports: ({ includeUpcoming, today = todayKst() }) =>
      supports.filter((s) => isVisible(s.dates, includeUpcoming, today)),
  };
}
