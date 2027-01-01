/**
 * 무인도의 책·사진집(T28 G2): 이벤트 화면에서는 눌러 본 훈련의 값이 지워지므로, 육성 화면에 있는 동안 나온 답을 그 턴의
 * 것으로 기억했다가 이벤트에서 쓴다. 이번 턴의 추천과 말이 어긋나지 않는다
 */
import { computed, effect, signal } from '@preact/signals';
import { latestTurn, type ChoiceAdviceInput } from '@uma/domain/training';
import { hasOutingChoice, outingChoice } from '@uma/domain/training-advice';
import { adviceInput, adviceOff, planNow } from './advice/advice-state.ts';
import { menuReads } from './advice/menu-reads.ts';
import { activeId, state } from './state.ts';

type Answer = 'raise' | 'keep' | null;
const known = signal<{ session: string; turn: number; answer: Answer } | null>(null);
const turnOf = () => latestTurn(state.value)?.turn ?? null;

effect(() => {
  const session = activeId.value;
  const menus = menuReads.value;
  // 훈련 메뉴를 나오면 값이 지워질 수 있다: 그때의 '모름'으로 앞의 답을 덮지 않는다
  if (!session || !menus.length) return;
  const i = adviceInput.value;
  const plan = planNow.value;
  const turn = i?.turn?.turn;
  // 턴이 막 바뀌었으면 앞 턴의 훈련이 아직 남아 있다
  if (!i || !plan || turn == null || menus.some((r) => r.turn !== turn)) return;
  const choice = outingChoice(i, adviceOff.value, plan);
  const answer = choice && (choice === 'book' ? 'raise' : 'keep');
  const had = known.peek();
  if (had?.session !== session || had.turn !== turn || had.answer !== answer)
    known.value = { session, turn, answer };
});

export const buildNow = computed<ChoiceAdviceInput['build']>(() => {
  if (adviceOff.value.has('scenario')) return null;
  // 메뉴를 나온 뒤 메인에서 계획 달성을 읽었으면 그 전에 기억한 답은 맞지 않는다
  if (latestTurn(state.value)?.islandMain?.done) return null;
  const k = known.value;
  const turn = turnOf();
  if (k && k.session === activeId.value && k.turn === turn) return k.answer;
  return hasOutingChoice(turn) ? 'unread' : null;
});
