/** 육성 카드 목록(개체의 육성마 고르기와 이름 짓기). 쓸 때 한 번 읽는다 */
import { signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import type { CatalogView } from '@uma/data';
import { data } from './data.ts';

const log = createLogger('factors');

/** 읽기 전이거나 실패했으면 null */
export const cardView = signal<CatalogView | null>(null);

export async function loadCards(): Promise<CatalogView | null> {
  if (cardView.value) return cardView.value;
  try {
    cardView.value = await data().catalog();
  } catch (e) {
    log.error('카드 데이터를 불러오지 못했습니다', e);
  }
  return cardView.value;
}

export const cardNameOf = async (id: string): Promise<string | null> =>
  (await loadCards())?.card(id)?.display.label ?? null;
