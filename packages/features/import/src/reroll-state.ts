/** 재획득 회차 검토 상태와 보내기(FAC-11). `live-state.ts`가 인식 사건을 넣고 `RerollPanel.tsx`가 그린다 */
import { computed, signal } from '@preact/signals';
import { IntentError } from '@uma/core';
import { intents } from '@uma/runtime';
import { m } from './messages.ts';
import {
  applyReroll,
  contentOf,
  factorsOf,
  isComplete,
  markSent,
  roundOf,
  setRerollId,
  targetOf,
  toSend,
  type RerollEvent,
  type RerollReview,
} from './reroll-review.ts';

export const reroll = signal<RerollReview>([]);
export const sendingReroll = signal(false);
let run = 0;
/** 지금 읽는 쪽(마지막으로 읽은 것) */
const reading = signal<{ group: string; key: string } | null>(null);

/** 새 연결: 인식기의 묶음 번호가 처음부터 다시 시작한다 */
export function startRerollRun(): void {
  run++;
  reading.value = null;
}

export function onReroll(e: RerollEvent): void {
  reroll.value = applyReroll(reroll.value, run, e);
  reading.value = { group: `${run}:${e.set}`, key: e.key };
}

/** 검토 목록을 비운다. 연결 중이면 다음에 읽는 것은 새 목록으로 쌓인다 */
export function clearReroll(): void {
  reroll.value = [];
  reading.value = null;
}

/** 버블 패널에 보일 한 줄(지금 읽는 회차와 줄 수). 읽은 것이 없으면 null */
export const rerollStatus = computed<string | null>(() => {
  const r = reading.value;
  const p = r && reroll.value.find((g) => g.id === r.group)?.pages.find((x) => x.key === r.key);
  return p ? m.reroll.reading(roundOf(p), p.rows.length, p.total, isComplete(p)) : null;
});

export const canSendReroll = (): boolean => intents.has('factors.addRerollRound');

/** 고른 회차를 차례로 재획득 비교로 보낸다. 실패하면 그때까지 보낸 것은 남기고 알릴 문구를 돌려준다 */
export async function sendReroll(): Promise<{ ok: boolean; text: string }> {
  if (sendingReroll.value) return { ok: false, text: '' };
  sendingReroll.value = true;
  let count = 0;
  try {
    const plan = reroll.value.flatMap((g) => toSend(g).map((p) => ({ group: g.id, page: p })));
    for (const { group, page } of plan) {
      const target = targetOf(reroll.value, group);
      const known = target.rerollId;
      try {
        const { rerollId } = await intents.send('factors.addRerollRound', {
          ...(known ? { rerollId: known } : {}),
          round: roundOf(page)!,
          factors: factorsOf(page),
          complete: isComplete(page),
          source: 'capture',
        });
        reroll.value = markSent(
          setRerollId(reroll.value, target.id, rerollId),
          group,
          page.key,
          contentOf(page),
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
