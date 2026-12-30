/**
 * 가진 스킬의 수만큼 강해지는 고유 효과 스냅숏(sources/support-skill-bonus.json).
 * GameTora 공개 서포트 목록의 고유 효과 종류 116만 쓴다. 숫자 뜻은 카드 페이지의 한국어 설명과 견줬다.
 *
 *   pnpm --filter @uma/build-data collect support-skill-bonus
 */
import path from 'node:path';
import type { SupportSkillBonus } from '@uma/schema/data';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { sid, stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';

const PER_SKILL_COUNT = 116;
const SKILLS: Record<number, SupportSkillBonus['skill']> = {
  1: 'speed',
  2: 'accel',
  3: 'recovery',
};
const KINDS: Record<number, SupportSkillBonus['bonus']['kind']> = {
  3: 'speed',
  4: 'stamina',
  5: 'power',
  6: 'guts',
  7: 'wit',
  8: 'training',
  30: 'skillPt',
};

export interface SupportSkillBonusSource {
  source: string;
  collectedAt: string;
  items: SupportSkillBonus[];
}

/** 모르는 종류의 번호가 나오면 실패한다 */
export function toSkillBonuses(cards: readonly any[]): SupportSkillBonus[] {
  return cards
    .flatMap((c) =>
      (c.unique?.effects ?? [])
        .filter((e: any) => e.type === PER_SKILL_COUNT)
        .map((e: any): SupportSkillBonus => {
          const [skill, kind] = [SKILLS[e.value], KINDS[e.value_1]];
          if (!skill || !kind)
            throw new Error(`support ${c.support_id}: 알 수 없는 고유 효과 ${JSON.stringify(e)}`);
          return {
            supportId: sid(c.support_id),
            skill,
            maxSkills: e.value_3,
            unlockLevel: c.unique.level,
            bonus: { kind, perSkill: e.value_2, max: e.value_2 * e.value_3 },
          };
        }),
    )
    .sort((a, b) => Number(a.supportId) - Number(b.supportId));
}

export async function collectSupportSkillBonus(): Promise<void> {
  const cards = (await politeJson(await gametoraDataUrl('support-cards'), 1500)) as any[];
  const out: SupportSkillBonusSource = {
    source: 'https://gametora.com/ko/umamusume/supports',
    collectedAt: todayKst(),
    items: toSkillBonuses(cards),
  };
  const file = path.join(SOURCES, 'support-skill-bonus.json');
  writeFile(file, stringify(out, true));
  console.log(`support-skill-bonus: ${out.items.length} → ${file}`);
}
