/**
 * 가계도 빠른 탐색 골든 대조(T09 완료 기준 1): 목표 가중치 0(상성만)에서 현행 searchPlans와
 * 같은 입력으로 1순위 점수가 같거나 높고, 현행이 성립한 케이스는 새 구현도 성립한다.
 */
import { describe, expect, it } from 'vitest';
import { buildAffinityIndex } from '@uma/domain/affinity';
import {
  mergeInheritedSkills,
  preciseSearch,
  resolveRequired,
  runToEnd,
  searchPlans,
} from '@uma/domain/lineage-search';
import type { AptitudeKey } from '@uma/domain/grades';
import type { AffinityFile, CardsFile, InheritedSkillsFile } from '@uma/schema/data';
import type { GoalPace } from '@uma/schema/goal';
import { readJson } from './load.ts';

interface Case {
  runner: string;
  pace: GoalPace;
  surface: 'turf' | 'dirt';
  distance: number;
  output: AptitudeKey;
  missing: string[];
  requiredSkills: string[];
  parentRequiredSkills: string[];
  score: number | null;
  scores: number[];
  slots: string[] | null;
  error: string | null;
}
const golden = readJson<{ cases: Case[] }>('fixtures/golden/lineage-search.json');
const cards = readJson<CardsFile>('packages/data/generated/cards.json').items;
const affinity = buildAffinityIndex(
  readJson<AffinityFile>('packages/data/generated/affinity.json'),
);
const inherited = mergeInheritedSkills(
  readJson<InheritedSkillsFile>('packages/data/generated/inherited-skills.json').items,
);
const ids = new Set(cards.map((c) => c.id));

function runCase(c: Case) {
  const missing = new Set(c.missing);
  const req = resolveRequired(c.requiredSkills, c.parentRequiredSkills, inherited, (id) =>
    ids.has(id),
  );
  if ('error' in req) return { alternatives: [], error: req.error, interrupted: false };
  return searchPlans({
    runner: cards.find((x) => x.id === c.runner)!,
    cards,
    isOwned: (id) => !missing.has(id),
    affinity,
    race: { surface: c.surface, distance: c.distance, pace: c.pace },
    output: c.output,
    required: req.groups,
  });
}

describe('가계도 빠른 탐색 골든', () => {
  it.each(golden.cases.map((c, i) => [i, c] as const))(
    '케이스 %i',
    (_, c) => {
      const out = runCase(c);
      const best = out.alternatives[0]?.score.base ?? null;
      if (c.score === null) {
        // 현행 실패: 새 구현도 실패하거나(같은 규칙) 성립 후보를 찾으면 그것도 허용
        if (best !== null)
          expect(out.alternatives[0]!.plan.checks.every((x) => x.passed)).toBe(true);
        return;
      }
      expect(best, out.error?.code).not.toBeNull();
      expect(best!).toBeGreaterThanOrEqual(c.score);
      expect(out.alternatives[0]!.score.complete).toBe(true);
    },
    30_000,
  );
});

describe('정밀 탐색(빠른 결과 + 개선)', () => {
  const ok = golden.cases.filter((c) => c.score !== null && !c.requiredSkills.length).slice(0, 4);
  it.each(ok.map((c, i) => [i, c] as const))(
    '케이스 %i: 1.5초 예산에서 현행 빠른 결과 이상',
    (_, c) => {
      const missing = new Set(c.missing);
      const out = runToEnd(
        preciseSearch(
          {
            runner: cards.find((x) => x.id === c.runner)!,
            cards,
            isOwned: (id) => !missing.has(id),
            affinity,
            race: { surface: c.surface, distance: c.distance, pace: c.pace },
            output: c.output,
          },
          { budgetMs: 1500, now: () => performance.now() },
        ),
      );
      expect(out.alternatives[0]!.score.base).toBeGreaterThanOrEqual(c.score!);
    },
    30_000,
  );
});
