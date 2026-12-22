/**
 * 골든 대조(T07 완료 기준 1): 목표 가중치를 현행 고정 가중치(필수 1000 / 북마크 60 / 공략 40 /
 * 기본 5 + 정적 일치 8×n)로 두면 새 덱 엔진(@uma/domain/deck)이 현행 balancedDeck과 같은 덱을 낸다.
 * 입력은 새 데이터(supports·support-performance·skills index·competitions)로 다시 만든다.
 * 조건 판정은 현행 동작 재현 컨텍스트(conditions.test.ts와 같음)를 쓴다.
 */
import { describe, expect, it } from 'vitest';
import { conditionContext, judgeWithContext } from '@uma/domain/conditions';
import {
  balancedDeck,
  BALANCED_WEIGHTS,
  buildCandidates,
  fixedSkillValues,
  type FixedSkillInput,
} from '@uma/domain/deck';
import { eventRules } from '@uma/domain/event-rules';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import { buildSkillIndex } from '@uma/domain/skills';
import type { SupportPerformanceFile, SupportsFile } from '@uma/schema/data';
import {
  competitionsFile,
  readJson,
  skillDetailsFile,
  skillIndexFile,
  withoutFollowRule,
} from './load.ts';

interface GoldenDeck {
  cases: {
    eventId: string;
    style: string;
    includeLowerRarity: boolean;
    runnerCharacterId: string;
    ownedSsr: string[];
    expected: { deck: string[]; missingRequired: string[] };
  }[];
}

const golden = readJson<GoldenDeck>('fixtures/golden/balanced-deck.json');
/**
 * 현행 데이터의 서포트 힌트·이벤트 스킬 목록. T01이 한국 이벤트(인벤)에 나오는 스킬을 eventSkills에
 * 합쳤다(T07 보고, 18장). 현행 결과 재현에는 현행 skills.json의 hint/event 역색인을 쓴다.
 */
const legacySkillLists = (() => {
  const lists = new Map<string, { hintSkills: string[]; eventSkills: string[] }>();
  const of = (id: string) => {
    if (!lists.has(id)) lists.set(id, { hintSkills: [], eventSkills: [] });
    return lists.get(id)!;
  };
  for (const s of readJson<{ skills: { id: string; hint?: string[]; event?: string[] }[] }>(
    'legacy/dist/data/skills.json',
  ).skills) {
    for (const sup of s.hint ?? []) of(String(sup)).hintSkills.push(String(s.id));
    for (const sup of s.event ?? []) of(String(sup)).eventSkills.push(String(s.id));
  }
  return lists;
})();
const supports = readJson<SupportsFile>('packages/data/generated/supports.json').items.map((s) => ({
  ...s,
  ...(legacySkillLists.get(s.id) ?? { hintSkills: [], eventSkills: [] }),
}));
const performance = readJson<SupportPerformanceFile>(
  'packages/data/generated/support-performance.json',
).items;
const indexFile = skillIndexFile();
const index = buildSkillIndex(indexFile, skillDetailsFile());
const competitions = new Map(competitionsFile().items.map((c) => [c.id, c]));

/**
 * 현행 데이터의 localized 값. T01이 "원본 localized=true여도 이름이 일본어면 false"로 고쳐
 * 222개가 달라졌다(그중 덱 후보 39개). 현행 결과 재현에는 현행 값을 쓴다.
 */
const legacyLocalized = new Map(
  readJson<{ skills: { id: string; localized: boolean }[] }>(
    'legacy/dist/data/skills.json',
  ).skills.map((s) => [s.id, s.localized]),
);

function skillInputs(eventId: string, style: RunningStyle): FixedSkillInput[] {
  const comp = competitions.get(eventId)!;
  const { is_basis_distance, ...rest } = conditionContext(raceContext(comp), style);
  const ctx = { ...rest, basis_distance: is_basis_distance };
  const rules = { ...eventRules(comp), banDebuffs: false };
  // 현행: 공백만 지우고 이름 비교
  const clean = (n: string) => n.replace(/\s/g, '');
  const guide = new Set((comp.recommendedByStyle?.[String(style)] ?? []).map(clean));
  return index.all
    .filter(
      (s) =>
        (legacyLocalized.get(s.id) ?? s.localized) &&
        s.factorEligible &&
        (s.hintSupports.length || s.eventSupports.length),
    )
    .map((s) => {
      const j = judgeWithContext({ ...withoutFollowRule(s), harm: null }, ctx, rules);
      return {
        id: s.id,
        suitable: j.verdict === 'ok' || j.verdict === 'dynamic',
        matches: j.matches,
        required: false,
        bookmarked: false,
        guide: guide.has(clean(s.name)),
        duplicate: false,
      };
    });
}

describe('균형 덱 골든', () => {
  for (const [i, c] of golden.cases.entries()) {
    it(`#${i} ${c.eventId} 각질 ${c.style}${c.includeLowerRarity ? ' R·SR 포함' : ''}`, () => {
      const owned = new Set(c.ownedSsr);
      const rarity = new Map(supports.map((s) => [s.id, s.rarity]));
      const candidates = buildCandidates({
        supports,
        performance,
        basis: 'max',
        includeLowerRarity: c.includeLowerRarity,
        ownership: {
          hasSupport: (id) => rarity.get(id)! < 3 || owned.has(id),
          supportLB: (id) => (rarity.get(id)! < 3 || owned.has(id) ? 4 : undefined),
        },
      });
      const skills = fixedSkillValues(skillInputs(c.eventId, Number(c.style) as RunningStyle));
      const result = balancedDeck(candidates, skills, {
        weights: BALANCED_WEIGHTS,
        excludedCharacters: [c.runnerCharacterId],
      });
      expect(result.slots.map((r) => r?.cardId ?? '')).toEqual(c.expected.deck);
      expect(result.missingRequired).toEqual(c.expected.missingRequired);
    });
  }
});
