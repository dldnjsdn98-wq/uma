/**
 * 글자 → 스킬(RUN-01). 붙여 넣은 글자와 사진에서 읽은 글자가 같이 쓴다. 화면을 모르는 순수 함수다.
 */
import type { SkillIndex } from '@uma/domain/skills';
import type { SkillDictionary } from '@uma/domain/training';

export interface SkillTextContext {
  names: SkillDictionary;
  index: Pick<SkillIndex, 'byId'>;
  /** 주자 카드의 본체 고유 id. 이름이 같은 계승 스킬과 가른다 */
  uniqueIds: readonly string[];
  /** 비슷한 이름으로 볼 최소 점수(0~1). 없으면 사전의 기준을 쓴다 */
  minScore?: number;
}

export interface SkillReads {
  /** 이름이 정확히 맞은 스킬 */
  exact: string[];
  /** 비슷한 이름으로 찾은 스킬(확인 필요) */
  guess: { skillId: string; raw: string }[];
  /** 찾지 못한 글자 */
  unknown: string[];
}

/** "스칼렛 릴리의 고양 Lv.4"의 레벨과 목록 기호를 뗀다 */
const clean = (raw: string) =>
  raw
    .replace(/^[\s\-*•·]+/, '')
    .replace(/\s*(?:Lv|레벨)\s*\.?\s*\d+\s*$/i, '')
    .trim();

/** 본체 고유와 계승은 이름이 같다. 주자 카드의 고유면 본체 고유로 본다 */
function ownVersion(id: string, { index, uniqueIds }: SkillTextContext): string {
  const skill = index.byId(id);
  return (skill?.inherited && skill.parents.find((p) => uniqueIds.includes(p))) || id;
}

export function readSkillLines(lines: readonly string[], ctx: SkillTextContext): SkillReads {
  const exact = new Set<string>();
  const guess = new Map<string, string>();
  const unknown = new Set<string>();
  for (const line of lines) {
    const raw = clean(line);
    if (!raw) continue;
    const hit = ctx.names.match(raw);
    if (!hit || hit.ambiguous || hit.score < (ctx.minScore ?? 0)) {
      unknown.add(raw);
      continue;
    }
    const id = ownVersion(hit.skill.id, ctx);
    if (hit.score === 1) exact.add(id);
    else if (!guess.has(id)) guess.set(id, raw);
  }
  return {
    exact: [...exact],
    guess: [...guess].flatMap(([skillId, raw]) => (exact.has(skillId) ? [] : [{ skillId, raw }])),
    unknown: [...unknown],
  };
}

/**
 * 붙여 넣은 글자를 스킬 한 개씩으로 나눈다. 한 줄에 여러 개를 쉼표로 적을 수 있다.
 * '레디, 땅!'처럼 이름에 쉼표가 든 스킬이 있어 줄 전체가 맞으면 나누지 않는다
 */
export const splitSkillText = (text: string, names: SkillDictionary): string[] =>
  text
    .split(/[\n\t]+/)
    .flatMap((line) => (names.match(clean(line))?.score === 1 ? [line] : line.split(/[,，]/)));
