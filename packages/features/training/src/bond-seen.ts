/**
 * 우정이 충분한 것을 본 카드(TRN-15의 우정도). 이벤트 화면에는 게이지가 없어, 훈련 메뉴에서 본 것을 이 육성 동안 기억한다.
 * 기록에는 적지 않는다: 앱을 다시 켜면 다음에 훈련을 눌러 볼 때 다시 안다
 */
import { computed, effect, signal } from '@preact/signals';
import { latestTurn } from '@uma/domain/training';
import { fullBonds } from '@uma/domain/training-advice';
import { menuReads } from './advice/menu-reads.ts';
import { catalog } from './data.ts';
import { activeId, state } from './state.ts';

const NONE: ReadonlySet<string> = new Set();
const seen = signal<{ session: string; cards: ReadonlySet<string> } | null>(null);

export const knownFullBonds = computed(() =>
  seen.value && seen.value.session === activeId.value ? seen.value.cards : NONE,
);

effect(() => {
  const session = activeId.value;
  if (!menuReads.value.length) return;
  const s = state.value;
  const turn = latestTurn(s)?.turn;
  const menus = menuReads.value.filter((r) => r.turn === turn);
  if (!session || turn == null || !menus.length) return;
  const known = seen.peek()?.session === session ? seen.peek()!.cards : NONE;
  const now = fullBonds(menus, s.deck.supports, (id) => catalog.value?.support(id));
  if (now.some((id) => !known.has(id)))
    seen.value = { session, cards: new Set([...known, ...now]) };
});
