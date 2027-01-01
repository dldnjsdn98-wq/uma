/**
 * 도감(카드·SSR 서포트) 읽기. @uma/data 로더만 쓴다(직접 fetch 금지).
 */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type CatalogView } from '@uma/data';
import { cardAliases } from '@uma/feature-collection/selectors';
import { DATA_BASE } from '@uma/runtime';
import type { OwnershipCatalog } from './ownership-json.ts';

export type ImportKind = 'cards' | 'supports';

export interface ImportItem {
  id: string;
  /** 이름과 의상(칭호) */
  label: string;
  /** 이름만 */
  name: string;
  keywords: string[];
}

export interface ImportCatalog {
  view: CatalogView;
  /** 대조 대상: 카드 전체, 서포트는 SSR만 */
  items: Record<ImportKind, ImportItem[]>;
  byId: Record<ImportKind, Map<string, ImportItem>>;
  ownership: OwnershipCatalog;
}

export const catalog = signal<ImportCatalog | null>(null);
export const catalogError = signal(false);
let loading: Promise<void> | null = null;

/** 사람의 이름. 비슷해 보이는 카드뿐이면 의상은 틀릴 수 있어 캐릭터 이름만 쓴다(D494) */
export function personName(
  p: { cardId: string | null; guessId?: string } | undefined,
): string | null {
  const cards = catalog.value?.byId.cards;
  if (p?.cardId) return cards?.get(p.cardId)?.label ?? null;
  return (p?.guessId && cards?.get(p.guessId)?.name) || null;
}

export function loadCatalog(): Promise<void> {
  loading ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })
    .catalog()
    .then((view) => {
      catalog.value = buildImportCatalog(view);
    })
    .catch(() => {
      loading = null;
      catalogError.value = true;
    });
  return loading;
}

function buildImportCatalog(view: CatalogView): ImportCatalog {
  const cards = view.cards.map((c) => ({
    id: c.id,
    label: c.display.label,
    name: c.display.name,
    keywords: [
      c.display.name,
      c.display.title,
      c.nameJa ?? '',
      c.titleJa ?? '',
      ...cardAliases(c.id),
    ].filter(Boolean),
  }));
  const supports = view.supports
    .filter((s) => s.rarity === 3)
    .map((s) => ({
      id: s.id,
      label: s.display.label,
      name: s.display.name,
      keywords: [s.display.name, s.display.title].filter(Boolean),
    }));
  return {
    view,
    items: { cards, supports },
    byId: {
      cards: new Map(cards.map((i) => [i.id, i])),
      supports: new Map(supports.map((i) => [i.id, i])),
    },
    ownership: {
      cards: new Set(view.cards.map((c) => c.id)),
      supportRarity: new Map(view.supports.map((s) => [s.id, s.rarity])),
    },
  };
}
