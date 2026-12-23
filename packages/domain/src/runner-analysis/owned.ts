/** 습득 스킬의 상·하위 단계, 진화, 계승 고유 처리 */
import type { SkillIndex } from '../skills/index.ts';
import type { OwnState, RunnerCard } from './types.ts';

type Index = Pick<SkillIndex, 'byId' | 'upper' | 'lower'>;

/** 중복과 상위 단계를 가진 하위 단계를 뺀다(게임에서는 상위 스킬이 하위 스킬을 대신한다) */
export function normalizeOwned(skillIds: readonly string[], index: Index): string[] {
  const ids = new Set(skillIds);
  // 데이터에 없는 id는 단계를 모르므로 그대로 둔다
  return [...ids].filter((id) => !index.byId(id) || !index.upper(id).some((up) => ids.has(up)));
}

/** 진화했을 수 있는 스킬: 진화 스킬을 가졌을 때 이 카드가 주는 금색 스킬과 그 하위 단계 */
function maybeEvolved(owned: ReadonlySet<string>, card: RunnerCard | null, index: Index) {
  const out = new Set<string>();
  if (!card || ![...owned].some((id) => index.byId(id)?.kind === 'evolution')) return out;
  const { innate, awakening, event } = card.skills;
  for (const id of [...innate, ...awakening, ...event]) {
    if (index.byId(id)?.kind !== 'rare') continue;
    for (const x of [id, ...index.lower(id)]) out.add(x);
  }
  return out;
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
  const owned = new Set([...ownedIds, ...(card?.skills.unique ?? [])]);
  const evolved = maybeEvolved(owned, card, index);
  const have = (id: string) => {
    if (owned.has(id) || index.upper(id).some((up) => owned.has(up))) return true;
    // 본체 고유를 가졌으면 같은 스킬의 계승 버전은 배울 수 없다
    const skill = index.byId(id);
    return skill?.kind === 'inherited' && skill.parents.some((p) => owned.has(p));
  };
  return {
    state(id) {
      if (have(id)) return { state: 'have', lowerId: null };
      if (evolved.has(id)) return { state: 'maybe-evolved', lowerId: null };
      // ×·서투름은 하위 단계로 이어져 있어도 가진 것이 아니다
      const lowerId =
        index.lower(id).find((x) => owned.has(x) && index.byId(x)?.harm !== 'penalty') ?? null;
      return { state: lowerId ? 'lower-only' : 'absent', lowerId };
    },
  };
}
