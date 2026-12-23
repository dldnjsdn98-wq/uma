/** 육성 기록 → 인자 평가 개체의 '키운 정보'(FAC-12). 보낼 값만 만들고, 모르는 칸은 비운 채 둔다 */
import { resolveScenario } from './scenario.ts';
import type { TrainingContext, TrainingState } from './session-types.ts';

/** 육성 기록에서 아는 키운 정보. 개체 id와 넣은 곳·때는 보내는 쪽이 붙인다 */
export interface RaisingInfo {
  scenarioId: string | null;
  /** 육성마 카드 id */
  trainee: string | null;
  /** 서포트 6칸 */
  supports: (string | null)[];
  /** 부모 2칸: 연결한 인자 평가 개체 id(카드만 알면 null) */
  parents: (string | null)[];
  /** 받은 힌트의 스킬 id(또렷이 읽었거나 사용자가 적은 것만) */
  hintSkillIds: string[];
}

const slots = (list: readonly (string | null | undefined)[], n: number) =>
  Array.from({ length: n }, (_, i) => list[i] ?? null);

/** 아는 것이 하나도 없으면 null(연결할 것이 없음) */
export function raisingInfo(
  state: Pick<TrainingState, 'deck' | 'parentLinks' | 'hints'>,
  scenarios: NonNullable<TrainingContext['scenarios']>,
  /** 연결할 개체와 지워진 개체는 부모로 넘기지 않는다 */
  isParent: (individualId: string) => boolean = () => true,
): RaisingInfo | null {
  const { deck, parentLinks, hints } = state;
  const info: RaisingInfo = {
    // 예전 기록은 이름이 들어 있을 수 있다. 목록에 없는 값은 넘기지 않는다
    scenarioId: resolveScenario(deck.scenario, scenarios)?.id ?? null,
    trainee: deck.trainee,
    supports: slots(deck.supports, 6),
    parents: slots(parentLinks, 2).map((id) => (id && isParent(id) ? id : null)),
    hintSkillIds: Object.values(hints)
      .filter((h) => h.hintLv > 0 && !h.uncertain)
      .map((h) => h.skillId)
      .sort(),
  };
  const known =
    info.scenarioId ||
    info.trainee ||
    info.supports.some(Boolean) ||
    info.parents.some(Boolean) ||
    info.hintSkillIds.length;
  return known ? info : null;
}
