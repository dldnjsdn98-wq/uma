/** 육성 기록 → 인자 평가 개체의 '키운 정보'(FAC-12, intent `factors.linkRaising`). 모르는 칸은 비운 채 둔다 */
import { FACTOR_LIMITS, type FactorRaisingInput } from '@uma/schema/factors';
import { resolveScenario } from './scenario.ts';
import type { TrainingContext, TrainingState } from './session-types.ts';

const slots = (list: readonly (string | null | undefined)[], n: number) =>
  Array.from({ length: n }, (_, i) => list[i] ?? null);

/** 아는 것이 하나도 없으면 null(연결할 것이 없음) */
export function raisingInfo(
  state: Pick<TrainingState, 'deck' | 'parentLinks' | 'hints'>,
  scenarios: NonNullable<TrainingContext['scenarios']>,
  /** 부모로 넘겨도 되는 개체인지. 연결할 개체 자신과 지워진 개체는 빼야 한다 */
  isParent: (individualId: string) => boolean = () => true,
): FactorRaisingInput | null {
  const { deck, parentLinks, hints } = state;
  // 같은 개체를 두 칸에 연결해 두었으면 하나만
  const parents = slots(parentLinks, 2).map((id, i, all) =>
    id && isParent(id) && all.indexOf(id) === i ? id : null,
  );
  const info: FactorRaisingInput = {
    // 예전 기록은 이름이 들어 있을 수 있다. 목록에 없는 값은 넘기지 않는다
    scenario: resolveScenario(deck.scenario, scenarios)?.id ?? null,
    trainee: deck.trainee,
    supports: slots(deck.supports, 6),
    parents,
    // 또렷이 읽었거나 사용자가 적은 힌트만
    hintSkillIds: Object.values(hints)
      .filter((h) => h.hintLv > 0 && !h.uncertain)
      .map((h) => h.skillId)
      .sort()
      .slice(0, FACTOR_LIMITS.raisingHints),
    source: 'training',
  };
  const known =
    info.scenario ||
    info.trainee ||
    info.supports.some(Boolean) ||
    info.parents.some(Boolean) ||
    info.hintSkillIds.length;
  return known ? info : null;
}
