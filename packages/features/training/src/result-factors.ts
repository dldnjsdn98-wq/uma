/** 결과 인자 → 인자 평가 개체(T12). 이번 육성마의 것이면 카드와 키운 정보도 함께 넘긴다 */
import { computed, signal } from '@preact/signals';
import { LAST_TURN, latestTurn, resultFactors, type ResultFactor } from '@uma/domain/training';
import { intents } from '@uma/runtime';
import { raisingOf, recordState } from './record-state.ts';
import { activeId, activeLog, canLinkRaising, linkRaising, state } from './state.ts';

export const canSendFactors = () => intents.has('factors.addIndividual');

export const results = computed(() => resultFactors(state.value.factors, activeLog.value));

/** 이번 육성마. 육성이 끝날 때가 아니면(육성 중에 본 부모의 인자일 수 있음) null */
export const resultTrainee = computed(() =>
  (latestTurn(state.value)?.turn ?? 0) >= LAST_TURN ? state.value.deck.trainee : null,
);

/** 이번 육성마의 인자를 이미 등록한 기록 */
const sent = signal<ReadonlySet<string>>(new Set());
export const resultSent = computed(() => !!activeId.value && sent.value.has(activeId.value));

/** 화면의 인자 카드 색 → 인자 분류 후보(흰색은 분류 후보가 아니라 뺀다, import와 같은 규칙) */
const COLOR_TO_CATEGORY = { blue: 'stat', red: 'aptitude', green: 'unique' } as const;

/** 'unlinked' = 등록했지만 키운 정보는 붙이지 못함 */
export async function sendFactors(rows: readonly ResultFactor[]): Promise<'sent' | 'unlinked'> {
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
  const { individualId } = await intents.send('factors.addIndividual', {
    factors,
    source: 'training',
    ...(cardId ? { cardId } : {}),
  });
  if (!record || !cardId) return 'sent';
  sent.value = new Set(sent.value).add(record);
  if (!canLinkRaising()) return 'sent';
  try {
    const s = await recordState(record);
    const raising = s && raisingOf(s, individualId);
    if (raising) await linkRaising(individualId, raising);
    return 'sent';
  } catch {
    return 'unlinked';
  }
}
