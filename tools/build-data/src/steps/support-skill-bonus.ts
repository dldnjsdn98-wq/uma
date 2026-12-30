import type { SupportPerformanceDetail, SupportSkillBonus } from '@uma/schema/data';

type Card = Pick<SupportPerformanceDetail, 'id' | 'unique'>;
type Read = Pick<SupportSkillBonus, 'skill' | 'maxSkills'> & {
  kind: SupportSkillBonus['bonus']['kind'];
  max: number;
};

const SKILLS: Record<string, SupportSkillBonus['skill']> = {
  速度が上がる: 'speed',
  加速力が上がる: 'accel',
  持久力を回復する: 'recovery',
};
const KINDS: Record<string, Read['kind']> = {
  トレーニング効果アップ: 'training',
  スピードボーナス: 'speed',
  スタミナボーナス: 'stamina',
  パワーボーナス: 'power',
  根性ボーナス: 'guts',
  賢さボーナス: 'wit',
  スキルPtボーナス: 'skillPt',
};
/** 가진 스킬을 세는 글. 규칙에 맞지 않는 새 표기도 여기에는 걸리게 넓게 잡는다 */
const COUNTS_SKILLS = /スキル[^、。\n]{0,6}所持|所持[^、。\n]{0,6}スキル/;
const RULE = /^最大(\d+)個まで(.+?)スキルの所持数に応じて(.+)$/;

/** 고유 효과의 일본어 글 → 세는 스킬과 오르는 것. 스킬을 세지 않으면 null, 세는데 읽지 못하면 실패 */
export function readSkillBonus({ id, unique }: Card): Read | null {
  if (!unique) return null;
  const text = unique.description.replace(/\s+/g, '');
  if (![text, ...unique.effects.map((e) => e.text)].some((t) => COUNTS_SKILLS.test(t))) return null;
  const m = RULE.exec(text);
  const skill = m && SKILLS[m[2]!];
  const kind = m && KINDS[m[3]!];
  const max = unique.effects.length === 1 ? unique.effects[0]!.value : null;
  if (!skill || !kind || !max)
    throw new Error(`support-skill-bonus ${id}: 읽지 못한 고유 효과 「${text}」`);
  return { skill, maxSkills: Number(m[1]), kind, max };
}

/** 효과표의 글과 GameTora 숫자가 카드마다 같아야 한다. 한쪽에만 있는 카드도 실패(새 카드가 조용히 빠지지 않게) */
export function buildSkillBonuses(
  cards: readonly Card[],
  listed: readonly SupportSkillBonus[],
): SupportSkillBonus[] {
  const read = new Map(
    cards.flatMap((c) => {
      const r = readSkillBonus(c);
      return r ? [[c.id, r] as const] : [];
    }),
  );
  const known = new Set(listed.map((x) => x.supportId));
  const only = [...read.keys()].filter((id) => !known.has(id));
  if (only.length)
    throw new Error(
      `support-skill-bonus: GameTora 스냅숏에 없는 카드 ${only.join(', ')}. collect support-skill-bonus로 다시 받으세요`,
    );
  for (const x of listed) {
    const r = read.get(x.supportId);
    if (!r) throw new Error(`support-skill-bonus ${x.supportId}: 효과표에 스킬을 세는 글이 없음`);
    const same =
      r.skill === x.skill &&
      r.maxSkills === x.maxSkills &&
      r.kind === x.bonus.kind &&
      r.max === x.bonus.max;
    if (!same)
      throw new Error(
        `support-skill-bonus ${x.supportId}: 두 출처가 다름 ${JSON.stringify(r)} ≠ ${JSON.stringify(x)}`,
      );
  }
  return [...listed];
}
