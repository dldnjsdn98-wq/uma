import { describe, expect, it } from 'vitest';
import type { SkillDetail, SupportSkillBonus } from '@uma/schema/data';
import index from '../../../data/generated/skills/index.json';
import details from '../../../data/generated/skills/details.json';
import bonuses from '../../../data/generated/support-skill-bonus.json';
import { buildSkillIndex } from '../skills/index.ts';
import { bonusSkillKinds } from '../support-perf/index.ts';
import { skillBonusFor } from './skill-bonus.ts';

const skills = buildSkillIndex(index as never, details as never);
const byId = new Map((details.items as unknown as SkillDetail[]).map((d) => [d.id, d]));
const detailOf = (id: string) => byId.get(id);
/** 속도 스킬 3개까지 */
const card = bonuses.items.find((b) => b.supportId === '30229') as SupportSkillBonus;
const base = { cards: [card], index: skills, detailOf };

/** 계열이 서로 다른, 그 종류 하나뿐인 스킬 */
const only = (kind: string) => [
  ...new Map(
    [...byId.values()]
      .filter((d) => {
        const e = skills.byId(d.id);
        const kinds = bonusSkillKinds(d);
        return e?.kind === 'normal' && kinds.length === 1 && kinds[0] === kind;
      })
      .map((d) => [skills.upper(d.id).at(-1) ?? d.id, d.id]),
  ).values(),
];
const speed = only('speed');
const [accel] = only('accel') as [string];
const unique = [...byId.values()].find(
  (d) => skills.byId(d.id)?.kind === 'unique' && bonusSkillKinds(d).includes('speed'),
)!.id;
const call = (buyable: string[], learned: string[] = [], x = base) =>
  skillBonusFor(x, buyable, new Set(learned));

describe('먼저 배우면 카드가 강해지는 스킬', () => {
  it('살 수 있는 것 가운데 카드가 세는 종류만', () => {
    expect(call([accel, speed[0]!], [accel])).toEqual({
      card,
      skillIds: [speed[0]],
      learned: { count: 0, more: false },
    });
    expect(call([accel], [accel])).toBeNull();
    expect(call([speed[0]!], [], { ...base, cards: [] })).toBeNull();
  });
  it('최대까지 배웠으면 말하지 않고, 남은 수만큼만 권한다', () => {
    expect(call([speed[3]!], speed.slice(0, 3))).toBeNull();
    expect(call(speed.slice(2, 5), speed.slice(0, 2))?.skillIds).toEqual([speed[2]]);
  });
  it('이미 배운 스킬과 같은 계열이면 수가 늘지 않는다', () => {
    const low = speed.find((id) => skills.upper(id).length > 0)!;
    const up = skills.upper(low).at(-1)!;
    expect(call([up], [low])).toBeNull();
  });
  it('고유 스킬은 세지 않고 수가 더 많을 수 있다고 적는다', () => {
    expect(call([speed[0]!], [speed[1]!, unique])?.learned).toEqual({ count: 1, more: true });
    expect(call([unique])).toBeNull();
  });
  it('배운 스킬을 읽은 적이 없으면 수를 모른다', () => {
    expect(call([speed[0]!])?.learned).toBeNull();
  });
  it('앞 카드가 다 찼으면 다음 카드를 본다', () => {
    const more = { ...card, supportId: 'b', maxSkills: 5 };
    const got = call([speed[4]!], speed.slice(0, 3), { ...base, cards: [card, more] });
    expect(got?.card.supportId).toBe('b');
  });
});
