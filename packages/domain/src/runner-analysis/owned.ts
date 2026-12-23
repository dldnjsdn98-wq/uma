/** 습득 스킬의 상·하위 단계, 진화, 계승 고유 처리 */
import type { SkillIndex } from '../skills/index.ts';
import type { OwnState, RunnerCard } from './types.ts';

type Index = Pick<SkillIndex, 'byId' | 'upper' | 'lower'>;

/** 진화해서 목록에 보이지 않는 스킬: 가진 진화 스킬의 원래 스킬 */
const evolvedBases = (owned: Iterable<string>, index: Index) =>
  new Set([...owned].flatMap((id) => index.byId(id)?.evolvesFrom?.skillId ?? []));

/** 중복과, 상위 단계나 진화 스킬로 바뀐 스킬을 뺀다(게임에서는 바뀐 스킬만 남는다) */
export function normalizeOwned(skillIds: readonly string[], index: Index): string[] {
  const ids = new Set(skillIds);
  const replaced = evolvedBases(ids, index);
  const gone = (id: string) =>
    replaced.has(id) || index.upper(id).some((up) => ids.has(up) || replaced.has(up));
  // 데이터에 없는 id는 단계를 모르므로 그대로 둔다
  return [...ids].filter((id) => !index.byId(id) || !gone(id));
}

export interface OwnedLookup {
  state(skillId: string): { state: OwnState; lowerId: string | null };
}

/** 목표 스킬을 가졌는지 찾는다. 카드의 본체 고유는 넣지 않았어도 가진 것으로 본다 */
export function ownedLookup(
  ownedIds: readonly string[],
  card: RunnerCard | null,
  index: Index,
): OwnedLookup {
  const listed = new Set([...ownedIds, ...(card?.skills.unique ?? [])]);
  const evolved = evolvedBases(listed, index);
  const owned = new Set([...listed, ...evolved]);
  const have = (id: string) => {
    if (owned.has(id) || index.upper(id).some((up) => owned.has(up))) return true;
    const skill = index.byId(id);
    // 한 스킬은 한 가지로만 진화한다. 다른 갈래로 진화했으면 이 진화는 가질 수 없다
    if (skill?.evolvesFrom && evolved.has(skill.evolvesFrom.skillId)) return true;
    // 본체 고유를 가졌으면 같은 스킬의 계승 버전은 배울 수 없다
    return skill?.kind === 'inherited' && skill.parents.some((p) => owned.has(p));
  };
  /** 바로 아래에서 가진 것: 진화하기 전 스킬이나 하위 단계. ×·서투름은 가진 것으로 치지 않는다 */
  const below = (id: string) => {
    const base = index.byId(id)?.evolvesFrom?.skillId;
    return [...(base ? [base] : []), ...index.lower(id)].find(
      (x) => owned.has(x) && index.byId(x)?.harm !== 'penalty',
    );
  };
  return {
    state(id) {
      if (have(id)) return { state: 'have', lowerId: null };
      const lowerId = below(id) ?? null;
      return { state: lowerId ? 'lower-only' : 'absent', lowerId };
    },
  };
}
