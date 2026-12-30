/** 결과 인자 → 인자 평가 개체(T12). 이번 육성마의 것이면 카드와 키운 정보도 함께 넘긴다 */
import { computed, signal } from '@preact/signals';
import { LAST_TURN, latestTurn, resultFactors, type ResultFactor } from '@uma/domain/training';
import { intents } from '@uma/runtime';
import { names } from './data.ts';
import type { ResultOffer } from './overlay-model.ts';
import { raisingOf, recordState } from './record-state.ts';
import { activeId, activeLog, canLinkRaising, linkRaising, state } from './state.ts';

export const canSendFactors = () => intents.has('factors.addIndividual');

export const results = computed(() => resultFactors(state.value.factors, activeLog.value));

/** 이번 육성마. 육성이 끝날 때가 아니면(육성 중에 본 부모의 인자일 수 있음) null */
export const resultTrainee = computed(() =>
  (latestTurn(state.value)?.turn ?? 0) >= LAST_TURN ? state.value.deck.trainee : null,
);

/** 육성이 끝났다고 볼 수 있다: 마지막 턴까지 읽었거나 사용자가 끝냈다 */
const runOver = computed(
  () => state.value.ended || (latestTurn(state.value)?.turn ?? 0) >= LAST_TURN,
);

/** 'unlinked' = 등록했지만 키운 정보는 붙이지 못함 */
export type SendState = 'sending' | 'sent' | 'unlinked' | 'failed';
/** 기록마다의 등록 상태. 앱 화면과 버블이 같이 본다 */
const sends = signal<ReadonlyMap<string, SendState>>(new Map());
const setSend = (record: string | null, s: SendState | null) => {
  if (!record) return;
  const next = new Map(sends.value);
  if (s) next.set(record, s);
  else next.delete(record);
  sends.value = next;
};
export const sendState = computed(() => sends.value.get(activeId.value ?? '') ?? null);
/** 이번 육성의 인자를 이미 등록했다 */
export const resultSent = computed(
  () => sendState.value === 'sent' || sendState.value === 'unlinked',
);

/** 화면의 인자 카드 색 → 인자 분류 후보(흰색은 분류 후보가 아니라 뺀다, import와 같은 규칙) */
const COLOR_TO_CATEGORY = { blue: 'stat', red: 'aptitude', green: 'unique' } as const;

/** 등록 중이거나 이미 등록했으면 아무 일도 하지 않고 null: 앱 화면과 버블에서 함께 누를 수 있다 */
export async function sendFactors(
  rows: readonly ResultFactor[],
): Promise<'sent' | 'unlinked' | null> {
  if (sendState.value === 'sending' || resultSent.value) return null;
  const factors = rows.flatMap((f) => {
    if (!f.name || !f.stars) return [];
    const category = f.color && f.color !== 'white' ? COLOR_TO_CATEGORY[f.color] : undefined;
    return {
      name: f.name,
      stars: f.stars,
      ...(category ? { colorCategory: category } : {}),
      // 일치도 0~100(다수결 충돌이면 낮게)
      confidence: f.conflict ? 50 : 90,
    };
  });
  if (!factors.length) throw new Error('factors');
  const record = activeId.value;
  const cardId = resultTrainee.value;
  const over = runOver.value;
  setSend(record, 'sending');
  let individualId: string;
  try {
    ({ individualId } = await intents.send('factors.addIndividual', {
      factors,
      source: 'training',
      ...(cardId ? { cardId } : {}),
    }));
  } catch (err) {
    setSend(record, 'failed');
    throw err;
  }
  const linked = !record || !cardId || (await linkRun(record, individualId));
  const done = linked ? 'sent' : 'unlinked';
  // 육성 중에 본 다른 사람의 인자는 몇이든 등록할 수 있다
  setSend(record, over ? done : null);
  return done;
}

/** 키운 정보를 붙인다. 못 붙였으면 false */
async function linkRun(record: string, individualId: string): Promise<boolean> {
  if (!canLinkRaising()) return true;
  try {
    const s = await recordState(record);
    const raising = s && raisingOf(s, individualId);
    if (raising) await linkRaising(individualId, raising);
    return true;
  } catch {
    return false;
  }
}

/** 버블에서 닫은 기록 */
const closed = signal<string | null>(null);
export const closeResult = () => void (closed.value = activeId.value);

const personKey = (rows: readonly ResultFactor[]) => rows[0]!.key;
/** 버블·오버레이의 [인자 평가에 등록](T19b). 육성이 끝나고 결과를 읽었을 때만 */
export const resultOffer = computed<ResultOffer | null>(() => {
  if (!activeId.value || closed.value === activeId.value || !runOver.value) return null;
  if (!canSendFactors()) return null;
  const { people, dropped } = results.value;
  const list = people
    .filter((rows) => rows.some((f) => f.stars))
    .map((rows) => ({
      id: personKey(rows),
      heads: rows.flatMap((f) =>
        f.color && f.color !== 'white' ? [{ name: f.name!, stars: f.stars, color: f.color }] : [],
      ),
      whites: rows.filter((f) => !f.color || f.color === 'white').length,
    }));
  if (!list.length) return null;
  const trainee = resultTrainee.value;
  return {
    trainee: (trainee && names.card(trainee)) ?? null,
    people: list,
    dropped,
    ...(sendState.value ? { state: sendState.value } : {}),
  };
});

/** 누르는 사이에 목록이 바뀌었으면 하지 않는다 */
export async function sendPerson(id: string): Promise<void> {
  const rows = resultOffer.value && results.value.people.find((r) => personKey(r) === id);
  // 실패는 sendState로 보인다
  if (rows) await sendFactors(rows).catch(() => undefined);
}
