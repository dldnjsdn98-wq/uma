/**
 * [지난 출주표 쓰기](T25): 저절로 시작한 육성에서, 같은 육성마의 지난 출주표와 목적을 버블이 한 번 묻는다. 누르지 않으면 넣지 않는다.
 * 물은 것을 닫거나 되돌리면 빈 출주표를 적어 '정한 것'으로 남긴다: 앱을 다시 켜도 그 육성에서는 다시 묻지 않는다
 */
import { batch, computed, signal } from '@preact/signals';
import { lastPlan, latestTurn, type PastPlan } from '@uma/domain/training';
import { deckOffer } from './deck-match-state.ts';
import { joinOffer } from './join-deck.ts';
import type { PastOffer } from './overlay-model.ts';
import { activeId, activeLog, live, records, setPurpose, setRaceEntries, state } from './state.ts';

const DECIDED: ReadonlySet<string> = new Set(['race-entries', 'set-purpose']);
const decidedCount = () => activeLog.value.filter((e) => DECIDED.has(e.kind)).length;

const past = computed<PastPlan | null>(() => {
  const s = state.value;
  const log = activeLog.value;
  if (!activeId.value || !live.value || s.ended) return null;
  // 첫 턴을 읽은 뒤에 묻는다: 시작 화면에서 덱을 다 읽기 전에 목적을 정하면 저장한 덱과 잇지 못한다(TRN-11)
  const turn = latestTurn(s)?.turn;
  if (turn == null) return null;
  // 직접 시작한 육성은 덱 창에서 이미 물었다. 출주표를 한 번이라도 정했으면 묻지 않는다
  if (log[0]?.kind === 'deck' || log.some((e) => e.kind === 'race-entries')) return null;
  const plan = lastPlan(
    records.value
      .filter((r) => r.id !== activeId.value)
      .map((r) => ({ createdAt: r.createdAt, trainee: r.summary.trainee, log: r.log })),
    s.deck.trainee,
  );
  // 이미 다 지나간 출주표는 쓸 데가 없다
  return plan?.entries.some((e) => e.turn >= turn) ? plan : null;
});

/** 방금 넣은 것. 그 뒤에 사용자가 출주표나 목적을 고쳤으면 되돌릴 것이 아니다 */
const used = signal<{ session: string; plan: PastPlan; purpose: boolean; count: number } | null>(
  null,
);
const usedNow = computed(() => {
  const u = used.value;
  return u?.session === activeId.value && u.count === decidedCount() && !state.value.ended
    ? u
    : null;
});

const offer = ({ entries, purpose }: PastPlan, withPurpose: boolean) => ({
  entries: entries.length,
  purpose: withPurpose ? purpose : null,
});

export const pastOffer = computed<PastOffer | null>(() => {
  const u = usedNow.value;
  if (u) return { kind: 'used', ...offer(u.plan, u.purpose) };
  // 이어받을 덱과 거의 같은 덱의 제안이 먼저다: 그것이 목적도 정한다
  if (!past.value || joinOffer.value || deckOffer.value?.kind === 'near') return null;
  return { kind: 'ask', ...offer(past.value, !state.value.purpose) };
});

export function usePast(): void {
  const plan = pastOffer.value?.kind === 'ask' ? past.value : null;
  if (!plan) return;
  batch(() => {
    // 이미 정한 목적은 그대로 둔다
    const purpose = !state.value.purpose && plan.purpose !== null;
    setRaceEntries(plan.entries);
    if (purpose) setPurpose(plan.purpose, true);
    used.value = { session: activeId.value!, plan, purpose, count: decidedCount() };
  });
}

export function undoPast(): void {
  const u = usedNow.value;
  if (!u) return;
  batch(() => {
    setRaceEntries([]);
    if (u.purpose) setPurpose(null);
    used.value = null;
  });
}

export function closePast(): void {
  if (usedNow.value) used.value = null;
  else if (pastOffer.value) setRaceEntries([]);
}
