/**
 * 시작 화면에서 읽은 덱을 저장한 덱(T07)과 잇기(TRN-11). 똑같을 때만 저절로 하고, 되돌리면 그 육성에서는 다시 하지 않는다:
 * 되돌린 것도 기록(빈 선택지, 정하지 않은 목적)이라 '사용자가 정한 것'이 된다
 */
import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { deckSelection } from '@uma/feature-deck/selectors';
import { matchSavedDeck, nearDeck, type DeckMatch } from './deck-match.ts';
import type { DeckOffer } from './overlay-model.ts';
import {
  activeId,
  activeLog,
  editDeck,
  live,
  setPlannedChoices,
  setPurpose,
  state,
} from './state.ts';

/** 사용자나 이 파일이 덱·선택지·목적을 정한 기록 */
const DECIDED: ReadonlySet<string> = new Set(['deck', 'plan-choices', 'set-purpose']);
const decidedCount = () => activeLog.value.filter((e) => DECIDED.has(e.kind)).length;

/** 저절로 이은 덱(알림과 [되돌리기]). 그 뒤에 사용자가 덱이나 목적을 고쳤으면 되돌릴 것이 아니라 사라진다 */
const linked = signal<{ session: string; deck: 'main' | 'factor'; count: number } | null>(null);
export const linkedDeck = computed(() => {
  const l = linked.value;
  return l?.session === activeId.value && l.count === decidedCount() && !state.value.ended
    ? l.deck
    : null;
});

/** 이 연결의 시작 화면에서 읽은 덱이고, 사용자가 덱·선택지·목적을 정한 적이 없다 */
const untouched = computed(() => {
  const conn = live.value?.conn;
  const log = activeLog.value;
  return (
    !!conn &&
    !state.value.ended &&
    log.some((e) => e.kind === 'deck-seen' && e.key.startsWith(`${conn}:`)) &&
    !decidedCount()
  );
});

const match = computed<DeckMatch>(() =>
  untouched.value ? matchSavedDeck(state.value.deck, deckSelection.value) : null,
);

/** [나중에]를 누른 기록 */
const skipped = signal<string | null>(null);
/** 한두 장 다른 인자작 덱. 권하기만 한다 */
export const nearSaved = computed(() =>
  match.value?.kind === 'near' && skipped.value !== activeId.value ? match.value : null,
);
export const skipNear = () => void (skipped.value = activeId.value);

/** 버블·오버레이의 제안(T19b). 저절로 이은 것의 알림은 닫으면 거기서만 사라진다: 앱 화면에는 [되돌리기]가 남는다 */
const linkedClosed = signal<string | null>(null);
export const deckOffer = computed<DeckOffer | null>(() => {
  const deck = linkedDeck.value;
  if (deck) return linkedClosed.value === activeId.value ? null : { kind: 'linked', deck };
  const near = nearSaved.value;
  return near && { kind: 'near', changed: near.changed, unread: near.unread };
});
export function closeDeckOffer(): void {
  if (linkedDeck.value) linkedClosed.value = activeId.value;
  else skipNear();
}

export function loadNear(): void {
  const saved = deckSelection.value;
  if (!saved || !nearSaved.value) return;
  const { deck, choices } = nearDeck(state.value.deck, saved);
  batch(() => {
    editDeck(deck);
    setPlannedChoices(choices);
    setPurpose('factor', true);
  });
}

function link(deck: 'main' | 'factor'): void {
  batch(() => {
    if (deck === 'factor') setPlannedChoices(deckSelection.value!.eventChoices);
    setPurpose(deck, true);
    linked.value = { session: activeId.value!, deck, count: decidedCount() };
  });
}

export function unlinkDeck(): void {
  const deck = linkedDeck.value;
  if (!deck) return;
  batch(() => {
    if (deck === 'factor') setPlannedChoices([]);
    setPurpose(null);
    linked.value = null;
  });
}

/** 앱 시작 때 한 번 */
export const wireDeckMatch = (): (() => void) =>
  effect(() => {
    const found = match.value;
    if (found?.kind === 'same') untracked(() => link(found.deck));
  });
