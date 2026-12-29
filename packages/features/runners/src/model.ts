/** 저장한 주자를 고치는 순수 함수와, 저장값 → 분석 입력 변환 */
import type { AptitudeKey } from '@uma/domain/grades';
import type { MissingSkill, RunnerInput } from '@uma/domain/runner-analysis';
import type { SkillIndex } from '@uma/domain/skills';
import type { StatKeyName } from '@uma/schema/goal';
import { m } from './messages.ts';
import { MAX_RUNNERS, MAX_SKILLS, type Runner, type RunnersState } from './store.ts';

export const statKey = (k: StatKeyName) => `stat:${k}`;
export const aptKey = (k: AptitudeKey) => `apt:${k}`;
export const skillKey = (id: string) => `skill:${id}`;

const EMPTY_STATS: Runner['stats'] = {
  speed: null,
  stamina: null,
  power: null,
  guts: null,
  wit: null,
};

export const newRunner = (
  id: string,
  name: string,
  card: { id: string; uniqueId: string | null } | null,
): Runner => ({
  id,
  name,
  cardId: card?.id ?? null,
  stats: { ...EMPTY_STATS },
  aptitudes: {},
  skillIds: card?.uniqueId ? [card.uniqueId] : [],
  review: [],
});

/** 지금 고른 주자(고른 것이 없거나 지워졌으면 첫 주자) */
export const activeRunner = (s: RunnersState): Runner | null =>
  s.runners.find((r) => r.id === s.activeId) ?? s.runners[0] ?? null;

/** 넣고 바로 고른다. 자리가 없으면 그대로 */
export const addRunner = (s: RunnersState, runner: Runner): RunnersState =>
  s.runners.length >= MAX_RUNNERS ? s : { activeId: runner.id, runners: [...s.runners, runner] };

export function removeRunner(s: RunnersState, id: string): RunnersState {
  const runners = s.runners.filter((r) => r.id !== id);
  return { activeId: s.activeId === id ? (runners[0]?.id ?? null) : s.activeId, runners };
}

/** 지운 주자를 원래 자리에 되돌린다(그 사이의 다른 변경은 그대로 둔다) */
export function restoreRunner(s: RunnersState, runner: Runner, at: number): RunnersState {
  if (s.runners.some((r) => r.id === runner.id) || s.runners.length >= MAX_RUNNERS) return s;
  return { activeId: runner.id, runners: s.runners.toSpliced(at, 0, runner) };
}

export const editRunner = (
  s: RunnersState,
  id: string,
  fn: (r: Runner) => Runner,
): RunnersState => ({ ...s, runners: s.runners.map((r) => (r.id === id ? fn(r) : r)) });

const reviewed = (r: Runner, ...keys: string[]) => r.review.filter((k) => !keys.includes(k));

/** 값을 직접 고치면 확인한 것으로 본다 */
export const setStat = (r: Runner, key: StatKeyName, value: number | null): Runner => ({
  ...r,
  stats: { ...r.stats, [key]: value },
  review: reviewed(r, statKey(key)),
});

export function setAptitude(r: Runner, key: AptitudeKey, grade: number | null): Runner {
  const { [key]: _, ...rest } = r.aptitudes;
  return {
    ...r,
    aptitudes: grade == null ? rest : { ...rest, [key]: grade },
    review: reviewed(r, aptKey(key)),
  };
}

export const addSkills = (r: Runner, ids: readonly string[]): Runner => ({
  ...r,
  skillIds: [...new Set([...r.skillIds, ...ids])].slice(0, MAX_SKILLS),
  review: reviewed(r, ...ids.map(skillKey)),
});

export const removeSkill = (r: Runner, id: string): Runner => ({
  ...r,
  skillIds: r.skillIds.filter((x) => x !== id),
  review: reviewed(r, skillKey(id)),
});

/**
 * 카드를 바꾼다. 이전 카드의 본체 고유는 빼고 새 카드의 본체 고유를 넣는다.
 * 카드를 고르기 전에 읽은 글자는 이름이 같은 계승 스킬로 들어가 있다. 본체 고유와 함께 가질 수 없어 뺀다
 */
export function setCard(
  r: Runner,
  cardId: string | null,
  uniquesOf: (cardId: string) => readonly string[],
  parentsOf: (skillId: string) => readonly string[],
): Runner {
  const uniques = cardId ? uniquesOf(cardId) : [];
  const old = r.cardId ? uniquesOf(r.cardId) : [];
  const sameName = r.skillIds.filter((id) => parentsOf(id).some((p) => uniques.includes(p)));
  const cleared = [...old, ...sameName].reduce(removeSkill, r);
  const own = uniques.at(-1);
  return { ...(own ? addSkills(cleared, [own]) : cleared), cardId };
}

/**
 * 카드를 바꾼 주자의 이름. 저절로 채운 이름(지금 카드의 이름이나 '주자 1')이면 새 카드의 이름으로 바꾸고,
 * 직접 쓴 이름은 그대로 둔다(D389)
 */
export function followName(
  r: Runner,
  cardId: string,
  nameOf: (cardId: string) => string | undefined,
): Runner {
  const automatic =
    (r.cardId != null && r.name === nameOf(r.cardId)) || m.runners.isDefaultName(r.name);
  const name = nameOf(cardId);
  return automatic && name ? { ...r, name } : r;
}

export const confirmAll = (r: Runner): Runner => ({ ...r, review: [] });
export const confirmOne = (r: Runner, key: string): Runner => ({ ...r, review: reviewed(r, key) });

/** 사진에서 읽고 확인하지 않은 값을 비운다 */
export function dropUnconfirmed(r: Runner): Runner {
  const pending = new Set(r.review);
  return {
    ...r,
    stats: Object.fromEntries(
      Object.entries(r.stats).map(([k, v]) => [k, pending.has(`stat:${k}`) ? null : v]),
    ) as Runner['stats'],
    aptitudes: Object.fromEntries(
      Object.entries(r.aptitudes).filter(([k]) => !pending.has(`apt:${k}`)),
    ),
    skillIds: r.skillIds.filter((id) => !pending.has(skillKey(id))),
    review: [],
  };
}

/** 이름과 카드만 남기고 넣은 값을 모두 비운다 */
export const emptied = (r: Runner): Runner => ({
  ...newRunner(r.id, r.name, null),
  cardId: r.cardId,
});

/** 분석 입력. 확인하지 않은 값은 모르는 값으로 둔다 */
export function toInput(r: Runner): RunnerInput {
  const { cardId, stats, aptitudes, skillIds } = dropUnconfirmed(r);
  return { cardId, stats, aptitudes, skillIds };
}

/** 덱으로 한 번에 넘기는 핵심 스킬 수. 많으면 카드 6장으로 무엇을 포기할지 고르기 어렵다 */
export const DECK_CORE = 10;

/** 덱으로 넘길 스킬: 발동 조건과 필수는 모두, 핵심은 순위가 높은 것부터. 고유(계승 포함)와 진화는 카드로 얻지 않는다 */
export function deckTargets(
  missing: readonly MissingSkill[],
  index: Pick<SkillIndex, 'byId'>,
): string[] {
  const fromCards = missing.filter((s) => {
    const kind = index.byId(s.skillId)?.kind;
    return kind === 'normal' || kind === 'rare';
  });
  const must = fromCards.filter((s) => s.trigger || s.grade === 'required');
  const core = fromCards.filter((s) => !must.includes(s)).slice(0, DECK_CORE);
  return [...must, ...core].map((s) => s.skillId);
}
