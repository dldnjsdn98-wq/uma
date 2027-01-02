/**
 * 스킬 화면이 어느 육성마의 것인지(D375). 목록의 맨 위는 그 육성마의 고유 스킬이고 처음부터 '획득 완료'다. 육성 중에
 * 배운 스킬(산 계승 고유 포함)은 맨 아래로 가므로, '획득 완료' 바로 아래에 살 수 있는 줄이 오는 것은 고유 스킬뿐이다
 * (실기기 캡처 tablet_skill_top·skills_brief_top·skill_buy_after)
 */
import type { SkillDictionary } from './catalog.ts';
import { SURE_NAME } from './skill-line.ts';

export interface ShownSkillLine {
  name: string | null;
  acquired: boolean;
  /** 필요 Pt를 읽었다(살 수 있는 줄) */
  priced: boolean;
}

interface UniqueCard {
  id: string;
  skills: { unique: readonly string[] };
}

/**
 * 화면에 보이는 줄(위에서부터)이 이 육성마의 것인지. 살 수 있는 줄이 안 보이거나 모르면 null.
 * 이름으로 견준다: 계승 고유는 원래 고유와 이름이 같고 id만 다르다
 */
export function isOwnSkillScreen(
  lines: readonly ShownSkillLine[],
  trainee: string,
  cards: readonly UniqueCard[],
  skills: SkillDictionary,
): boolean | null {
  const [top, next] = lines;
  const buyable = (x: ShownSkillLine | undefined) => !!x?.priced && !x.acquired;
  if (!top?.name || !top.acquired || !cards.some((c) => c.id === trainee)) return null;
  const m = skills.match(top.name);
  if (!m || m.ambiguous || m.score < SURE_NAME) return null;
  const owners = cards.filter((c) =>
    c.skills.unique.some((u) => skills.byId(u)?.name === m.skill.name),
  );
  // 남의 목록에 있는 산 계승 고유일 수 있다: 산 것은 맨 아래에 모이므로, 아래에 살 수 있는 줄이 보일 때만 이 육성마의 것으로 본다
  if (owners.some((c) => c.id === trainee)) return lines.some(buyable) || null;
  // 이것도 산 계승 고유일 수 있다: 바로 아래가 살 수 있는 줄일 때만 남의 고유 스킬로 본다
  return owners.length && buyable(next) ? false : null;
}
