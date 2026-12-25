/**
 * 글자 → 스킬(RUN-01). 붙여 넣은 글자와 사진에서 읽은 글자가 같이 쓴다. 화면을 모르는 순수 함수다.
 */
import type { SkillIndex } from '@uma/domain/skills';
import type { SkillDictionary } from '@uma/domain/training';
import { buildJamoNames, type JamoNames } from './jamo.ts';

export interface SkillTextContext {
  names: SkillDictionary;
  index: Pick<SkillIndex, 'byId' | 'all'>;
  /** 주자 카드의 본체 고유 id. 이름이 같은 계승 스킬과 가른다 */
  uniqueIds: readonly string[];
}

export interface SkillReads {
  /** 이름이 정확히 맞은 스킬 */
  exact: string[];
  /** 비슷한 이름으로 찾은 스킬(확인 필요) */
  guess: { skillId: string; raw: string }[];
  /** 찾지 못한 글자 */
  unknown: string[];
}

/**
 * "스칼렛 릴리의 고양 Lv.4"의 레벨과 앞쪽 부스러기를 뗀다. 글자 인식은 끝의 ○를 자음 ㅇ으로,
 * '레이스의 진수・체'의 가운뎃점을 붙임표로 읽는다(붙임표가 든 스킬 이름은 없다)
 */
export const cleanName = (raw: string): string =>
  raw
    .replace(/^[\s\-*•·.,、。'"`|]+/, '')
    .replace(/\s*(?:Lv|레벨)\s*\.?\s*\d+\s*$/i, '')
    .replace(/([가-힣])\s*ㅇ\s*$/, '$1○')
    .replace(/([가-힣])\s*[-–—]\s*(?=[가-힣])/g, '$1・')
    .trim();

/** 본체 고유와 계승은 이름이 같다. 주자 카드의 고유면 본체 고유로 본다 */
function ownVersion(
  id: string,
  { index, uniqueIds }: Pick<SkillTextContext, 'index' | 'uniqueIds'>,
): string {
  const skill = index.byId(id);
  return (skill?.inherited && skill.parents.find((p) => uniqueIds.includes(p))) || id;
}

/** 카드를 모르고 읽은 스킬을 그 카드의 주자가 가진 것으로 바꾼다 */
export function ownSkills(
  reads: SkillReads,
  ctx: Pick<SkillTextContext, 'index' | 'uniqueIds'>,
): SkillReads {
  return {
    ...reads,
    exact: [...new Set(reads.exact.map((id) => ownVersion(id, ctx)))],
    guess: reads.guess.map((g) => ({ ...g, skillId: ownVersion(g.skillId, ctx) })),
  };
}

const jamoNames = new WeakMap<object, JamoNames>();

/** 사전이 못 찾은 이름을 자모로 찾는다. 처음 쓸 때 한 번 만든다 */
function nearestByJamo(raw: string, { index, names }: SkillTextContext) {
  let jamo = jamoNames.get(index.all);
  if (!jamo) {
    jamo = buildJamoNames(index.all.filter((s) => s.localized).map((s) => s.name));
    jamoNames.set(index.all, jamo);
  }
  const name = jamo.nearest(raw);
  return name ? names.match(name) : null;
}

export function readSkillLines(lines: readonly string[], ctx: SkillTextContext): SkillReads {
  const exact = new Set<string>();
  const guess = new Map<string, string>();
  const unknown = new Set<string>();
  for (const line of lines) {
    const raw = cleanName(line);
    if (!raw) continue;
    const found = ctx.names.match(raw);
    const hit = found ?? nearestByJamo(raw, ctx);
    if (!hit || hit.ambiguous) {
      unknown.add(raw);
      continue;
    }
    const id = ownVersion(hit.skill.id, ctx);
    // 자모로 찾은 것은 확정하지 않는다
    if (found?.score === 1) exact.add(id);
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
    .flatMap((line) => (names.match(cleanName(line))?.score === 1 ? [line] : line.split(/[,，]/)));
