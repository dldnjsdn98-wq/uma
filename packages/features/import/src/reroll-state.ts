/** 재획득 회차 검토 상태와 보내기(FAC-11). `live-state.ts`가 인식 사건을 넣고 `RerollPanel.tsx`가 그린다 */
import { computed, signal } from '@preact/signals';
import { IntentError } from '@uma/core';
import { rerollPickFor, type RerollPickSummary } from '@uma/feature-factors/selectors';
import { intents } from '@uma/runtime';
import { m } from './messages.ts';
import {
  applyReroll,
  contentOf,
  factorsOf,
  isComplete,
  markSent,
  roundOf,
  roundsForPick,
  setRerollId,
  targetOf,
  toSend,
  type RerollEvent,
  type RerollPage,
  type RerollReview,
} from './reroll-review.ts';

export const reroll = signal<RerollReview>([]);
export const sendingReroll = signal(false);
let run = 0;
let clears = 0;
/** 비운 횟수: 인식기가 이것을 보고 읽던 회차를 버린다 */
export const rerollClears = (): number => clears;
/** 지금 읽는 쪽(마지막으로 읽은 것) */
const reading = signal<{ group: string; key: string } | null>(null);
/** 재획득 화면에 들어온 뒤 회차를 읽었는지. 다른 화면에 다녀오면 다시 읽어 같은 목록인지 확인할 때까지 false */
const confirmed = signal(false);

/** 새 연결: 인식기의 묶음 번호가 처음부터 다시 시작한다 */
export function startRerollRun(): void {
  run++;
  reading.value = null;
  confirmed.value = false;
}

/** 연결이 끊김: 기다리라는 안내와 버블의 한 줄을 거둔다. 읽은 회차는 남긴다 */
export function endRerollRun(): void {
  reading.value = null;
  confirmed.value = false;
}

/** 재획득 화면을 떠남: 추천을 거둔다. 다음에 연 화면이 다른 육성일 수 있다 */
export function leaveReroll(): void {
  confirmed.value = false;
}

/** 지금 읽는 회차가 앞서 읽은 줄을 기다리는 중인지. 다른 회차로 넘어갔거나 끊겼으면 아니다 */
export const isWaiting = (group: string, p: RerollPage): boolean =>
  p.waiting && reading.value?.group === group && reading.value.key === p.key;

export function onReroll(e: RerollEvent): void {
  reroll.value = applyReroll(reroll.value, run, e);
  reading.value = { group: `${run}:${e.set}`, key: e.key };
  confirmed.value = true;
}

/** 검토 목록을 비운다. 연결 중이면 다음에 읽는 것은 새 목록으로 쌓인다 */
export function clearReroll(): void {
  clears++;
  reroll.value = [];
  reading.value = null;
  confirmed.value = false;
}

/** 버블 패널에 보일 한 줄(지금 읽는 회차와 줄 수). 읽은 것이 없으면 null */
export const rerollStatus = computed<string | null>(() => {
  const r = reading.value;
  const p = r && reroll.value.find((g) => g.id === r.group)?.pages.find((x) => x.key === r.key);
  return p ? m.reroll.reading(roundOf(p), p.rows.length, p.total, isComplete(p), p.waiting) : null;
});

const picking = computed(() => {
  const r = reading.value;
  if (!r || !confirmed.value) return null;
  const page = reroll.value.find((g) => g.id === r.group)?.pages.find((p) => p.key === r.key);
  // 돌아온 회차가 앞서 읽은 것과 같은 목록인지 아직 모른다
  if (!page || page.waiting) return null;
  return roundsForPick(reroll.value, r.group);
});

/** 버블 패널에 보일 회차 추천(FAC-11). 재획득 화면을 읽는 동안만 있다 */
export const rerollPick = computed<RerollPickSummary | null>(() => {
  const p = picking.value;
  return p && (p.rounds.length || p.rerollId) ? rerollPickFor(p.rounds, p.rerollId) : null;
});

/** 진단 한 줄: 견준 회차와 추천의 종류만. 이름·이유는 남기지 않는다 */
export function rerollPickLine(): string | null {
  const pick = rerollPick.value;
  if (!pick) return null;
  const rounds = picking.value!.rounds.map((r) => `${r.round}${r.complete ? '' : '-'}`).join(',');
  return `UmaCapture reroll-pick rounds=${rounds || 'n'} saved=${picking.value!.rerollId ? 1 : 0} kind=${pick.kind}`;
}

export const canSendReroll = (): boolean => intents.has('factors.addRerollRound');

/** 고른 회차를 차례로 재획득 비교로 보낸다. 실패하면 그때까지 보낸 것은 남기고 알릴 문구를 돌려준다 */
export async function sendReroll(): Promise<{ ok: boolean; text: string }> {
  if (sendingReroll.value) return { ok: false, text: '' };
  sendingReroll.value = true;
  let count = 0;
  try {
    const plan = reroll.value.flatMap((g) =>
      toSend(reroll.value, g).map((p) => ({ group: g.id, page: p })),
    );
    for (const { group, page } of plan) {
      const target = targetOf(reroll.value, group);
      const known = target.rerollId;
      try {
        const complete = isComplete(page);
        const send = (id: string | null) =>
          intents.send('factors.addRerollRound', {
            ...(id ? { rerollId: id } : {}),
            round: roundOf(page)!,
            factors: factorsOf(page),
            complete,
            source: 'capture',
          });
        const { rerollId } = await send(known);
        // 받는 쪽은 '다 읽음'을 다시 '다 읽음'으로 받을 때만 옛 줄을 바꾼다. 덜 읽은 채 보냈던 회차는 한 번 더 보내,
        // 그때 잘못 읽은 이름이 남지 않게 한다
        if (complete && page.sent !== null && !page.sentComplete) await send(rerollId);
        reroll.value = markSent(
          setRerollId(reroll.value, target.id, rerollId),
          group,
          page.key,
          contentOf(page),
          complete,
        );
        count++;
      } catch (e) {
        // 비교 화면에서 묶음을 지웠다: 다음에 보내면 새로 만든다
        if (known && e instanceof IntentError) {
          reroll.value = setRerollId(reroll.value, target.id, null);
          return { ok: false, text: m.reroll.gone };
        }
        return { ok: false, text: m.reroll.failed };
      }
    }
    return count ? { ok: true, text: m.reroll.sent(count) } : { ok: false, text: '' };
  } finally {
    sendingReroll.value = false;
  }
}
