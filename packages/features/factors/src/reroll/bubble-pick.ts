/** 아직 보내지 않은 회차의 추천(FAC-11, 버블의 가져오기 카드) */
import { persisted } from '@uma/runtime';
import type { FactorEntryInput, FactorRerollRound } from '@uma/schema/factors';
import { catalog, ensureCatalog } from '../state.ts';
import { prefsStore } from '../store.ts';
import { roundFromInput } from './actions.ts';
import { comparisonBasis, pickFor } from './comparison.ts';
import { mergeRound, withRound } from './edit.ts';
import { pickText, type RerollPickSummary } from './pick-text.ts';
import { rerolls } from './state.ts';

const prefs = persisted(prefsStore);

/** 화면에서 읽어 둔 회차. `factors.addRerollRound`로 보낼 값과 같다 */
export interface RerollReading {
  round: number;
  factors: readonly FactorEntryInput[];
  /** 목록을 끝까지 읽었는지 */
  complete: boolean;
}

/**
 * 읽어 둔 회차를 지금 비교로 보내면 나올 추천. 보낼 때와 같은 규칙(`factors.addRerollRound`)으로 이름을 고치고
 * 저장된 묶음의 회차와 합치므로 비교 화면과 같은 답이 나온다. 조건 인자는 비교 화면처럼 판정 기준의 것을 쓴다.
 * 저장된 묶음이 지워졌으면 넘긴 회차만으로 견준다.
 *
 * null: 회차가 하나뿐임, 인자 사전·판정 기준·저장된 묶음을 아직 못 읽음(사전은 읽기를 시작한다), 목표를 계산하는 중.
 */
export function rerollPickFor(
  rounds: readonly RerollReading[],
  rerollId: string | null,
): RerollPickSummary | null {
  const cat = catalog.value;
  const saved = rerolls.value;
  const basis = comparisonBasis();
  const { required } = prefs.value.value.criteria;
  if (!cat) {
    void ensureCatalog();
    return null;
  }
  if (!prefs.loaded.value || (rerollId !== null && !saved)) return null;
  const before = saved?.find((r) => r.id === rerollId)?.rounds ?? [];
  const all = rounds.reduce<readonly FactorRerollRound[]>((list, r) => {
    const old = list.find((x) => x.round === r.round);
    return withRound(list, mergeRound(old, roundFromInput({ ...r, source: 'capture' }, cat, '')));
  }, before);
  const pick = all.length > 1 ? pickFor(all, required, cat, basis) : null;
  return pick && pickText(pick);
}
