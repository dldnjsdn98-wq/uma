/**
 * 진화 스킬 → 원래 스킬 스냅숏(sources/skill-evolutions.json). GameTora 공개 스킬 목록의 `pre_evo`만 쓴다.
 *
 *   pnpm --filter @uma/build-data collect skill-evolutions
 */
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { byId, sid, stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';

export interface SkillEvolution {
  /** 진화 스킬 */
  id: string;
  /** 진화하기 전 스킬 */
  from: string;
  /** 진화시키는 육성 카드. 시나리오 진화는 null */
  cardId: string | null;
  /** 진화시키는 시나리오의 GameTora 번호. 카드 진화는 null */
  scenario: number | null;
}

/** GameTora 스킬 목록 → 진화 관계(id순). 카드·시나리오 중 정확히 하나가 있어야 한다 */
export const toSkillEvolutions = (skills: readonly any[]): SkillEvolution[] =>
  skills
    .filter((s) => s.pre_evo)
    .map((s) => {
      const { old, card_id: card, scenario_id: scenario } = s.pre_evo;
      if ((card == null) === (scenario == null))
        throw new Error(`skill ${s.id}: 진화 주체를 알 수 없음 ${JSON.stringify(s.pre_evo)}`);
      return {
        id: sid(s.id),
        from: sid(old),
        cardId: card == null ? null : sid(card),
        scenario: scenario == null ? null : Number(scenario),
      };
    })
    .sort(byId);

export async function collectSkillEvolutions(): Promise<void> {
  const skills = (await politeJson(await gametoraDataUrl('skills'), 1500)) as any[];
  const items = toSkillEvolutions(skills);
  const file = path.join(SOURCES, 'skill-evolutions.json');
  writeFile(
    file,
    stringify(
      {
        source: 'https://gametora.com/ko/umamusume/skills',
        collectedAt: todayKst(),
        items,
      },
      true,
    ),
  );
  console.log(`skill-evolutions: ${items.length} → ${file}`);
}
