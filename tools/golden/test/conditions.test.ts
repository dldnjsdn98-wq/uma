/**
 * 골든 대조: 새 조건 판정(@uma/domain/conditions)이 legacy compatibility와 같은 결과를 내는지.
 * 1) 현행 동작 재현(근간 거리 키 오타·디버프 분류 없음·분기 사이 선후 모름)으로 바꾸면 2,220개 × 8케이스가 완전히 같다.
 * 2) 실제 판정과의 차이는 의도된 수정 4가지(근간 거리 키, 자기 페널티 제외, 디버프 금지,
 *    먼저 발동할 분기가 맞지 않는 스킬 불일치 D44)뿐이다.
 */
import { describe, expect, it } from 'vitest';
import {
  conditionContext,
  parseCondition,
  judgeSkill,
  judgeWithContext,
  type SkillJudgement,
} from '@uma/domain/conditions';
import { eventRules } from '@uma/domain/event-rules';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import { buildSkillIndex } from '@uma/domain/skills';
import {
  competitionsFile,
  readJson,
  skillDetailsFile,
  skillIndexFile,
  withoutFollowRule,
} from './load.ts';

interface GoldenConditions {
  skillIds: string[];
  cases: { eventId: string; style: string; results: string }[];
}

const golden = readJson<GoldenConditions>('fixtures/golden/conditions.json');
const indexFile = skillIndexFile();
const index = buildSkillIndex(indexFile, skillDetailsFile());
const competitions = new Map(competitionsFile().items.map((c) => [c.id, c]));

/** V=적합, U=확인 필요(적합 처리), u=부적합, B=금지(골든 파일 notes) */
const code = (j: SkillJudgement) =>
  j.verdict === 'banned' ? 'B' : j.verdict === 'ok' ? 'V' : j.verdict === 'dynamic' ? 'U' : 'u';

/** 먼저 발동할 분기만 따로 판정하면 불일치인 스킬 */
const leadersMismatch = (id: string, race: ReturnType<typeof raceContext>, style: RunningStyle) => {
  const skill = index.byId(id)!;
  const isFollower = (g: { precondition: string; condition: string }) =>
    /is_activate_other_skill_detail/.test(g.precondition + g.condition);
  const leaders = skill.conditionGroups.filter((g) => !isFollower(g));
  return (
    leaders.length > 0 &&
    leaders.length < skill.conditionGroups.length &&
    judgeSkill({ ...skill, conditionGroups: leaders }, race, style).reason === 'mismatch'
  );
};

const usesBasisDistance = (id: string) =>
  index
    .byId(id)!
    .conditionGroups.some((g) => /is_basis_distance/.test(g.precondition + g.condition));

describe('조건 판정 골든', () => {
  it('골든 스킬 목록이 새 데이터와 같다(순서 무관)', () => {
    expect([...golden.skillIds].sort()).toEqual(indexFile.items.map((s) => s.id).sort());
  });

  for (const c of golden.cases) {
    const comp = competitions.get(c.eventId)!;
    const style = Number(c.style) as RunningStyle;
    const race = raceContext(comp);

    it(`${c.eventId} 각질 ${c.style}: 현행 동작 재현 시 완전 일치`, () => {
      const { is_basis_distance, ...rest } = conditionContext(race, style);
      const legacyCtx = { ...rest, basis_distance: is_basis_distance };
      const legacyRules = { ...eventRules(comp), banDebuffs: false };
      const out = golden.skillIds
        .map((id) =>
          code(
            judgeWithContext(
              { ...withoutFollowRule(index.byId(id)!), harm: null },
              legacyCtx,
              legacyRules,
            ),
          ),
        )
        .join('');
      expect(out).toBe(c.results);
    });

    it(`${c.eventId} 각질 ${c.style}: 차이는 의도된 수정뿐`, () => {
      const diffs = { basis: 0, penalty: 0, debuff: 0, blocked: 0 };
      golden.skillIds.forEach((id, i) => {
        const skill = index.byId(id)!;
        const j = judgeSkill(skill, race, style);
        const now = code(j);
        const was = c.results[i]!;
        if (now === was) return;
        if (j.reason === 'penalty' && (was === 'V' || was === 'U')) diffs.penalty++;
        else if (now === 'B' && skill.harm === 'debuff' && race.rules.banDebuffs) diffs.debuff++;
        else if (now === 'u' && was === 'U' && leadersMismatch(id, race, style)) diffs.blocked++;
        else if (usesBasisDistance(id)) diffs.basis++;
        else throw new Error(`설명되지 않는 차이: ${id} ${skill.name} ${was} → ${now}`);
      });
      // 디버프 금지는 금지 정책이 있는 대회(cm39)에서만 생긴다
      if (!race.rules.banDebuffs) expect(diffs.debuff).toBe(0);
      expect(diffs.penalty + diffs.basis + diffs.debuff).toBeGreaterThan(0);
      expect(diffs.blocked).toBeGreaterThan(0);
    });
  }

  it('대표 사례', () => {
    const cm39 = raceContext(competitions.get('cm39')!); // 한신 잔디 2200 우 여름, 디버프 금지
    const j = (id: string, style: RunningStyle = 2) => judgeSkill(index.byId(id)!, cm39, style);
    expect(j('200011').verdict).toBe('ok'); // 시계(우) 방향◎
    expect(j('200183')).toMatchObject({ verdict: 'ng', reason: 'penalty' }); // 여름 우마무스메×(현행 V)
    expect(j('200053')).toMatchObject({ verdict: 'ng', reason: 'penalty' }); // 한신 경기장×
    expect(j('201021').verdict).toBe('banned'); // 도망 금지령: 목록 이름엔 없는 금색 디버프
    expect(j('201022').verdict).toBe('banned'); // 앞지르기 금지: 목록에 있음
    expect(j('200133').reason).toBe('mismatch'); // 근간거리×: 2200m는 비근간 → 발동 안 함(현행은 키 오타로 통과)
    expect(j('200143')).toMatchObject({ verdict: 'ng', reason: 'penalty' }); // 비근간거리×
  });

  it('데이터의 모든 조건 항을 문법대로 읽는다(문법 밖 raw 항 0개)', () => {
    const raw = indexFile.items.flatMap((s) =>
      s.conditionGroups.flatMap((g) =>
        [g.precondition, g.condition].flatMap((e) =>
          parseCondition(e)
            .branches.flat()
            .filter((t) => t.kind === 'raw')
            .map((t) => `${s.id}: ${t.kind === 'raw' ? t.text : ''}`),
        ),
      ),
    );
    expect(raw).toEqual([]);
  });
});
