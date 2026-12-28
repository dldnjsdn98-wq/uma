import type { Character } from '@uma/schema/data';
import type { FanGoalsSource } from '../collect/fan-goals';

/** 육성마에 팬 수 목표를 붙인다(T25). 목록에 없는 육성마면 멈춘다 */
export function addFanGoals(
  characters: readonly Character[],
  { items }: Pick<FanGoalsSource, 'items'>,
): Character[] {
  const goals = new Map(items.map((x) => [String(x.character), x.goals]));
  const known = new Set(characters.map((c) => c.id));
  const unknown = [...goals.keys()].filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`fan-goals: 없는 육성마 ${unknown.join(', ')}`);
  return characters.map((c) => (goals.has(c.id) ? { ...c, fanGoals: goals.get(c.id)! } : c));
}
