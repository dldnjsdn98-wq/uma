/**
 * 골든 대조: 새 조건 판정(@uma/domain/conditions)이 legacy compatibility와 같은 결과를 내는지.
 * 한국 서버의 조정(D358)으로 발동 조건이 바뀐 스킬은 골든을 만든 때의 조건으로 되돌려 견준다.
 * 1) 현행 동작 재현(근간 거리 키 오타·디버프 분류 없음·분기 사이 선후 모름)으로 바꾸면 2,220개 × 8케이스가 완전히 같다.
 * 2) 실제 판정과의 차이는 의도된 수정 4가지(근간 거리 키, 자기 페널티 제외, 디버프 금지,
 *    먼저 발동할 분기가 맞지 않는 스킬 불일치 D44)뿐이다.
 */
import { describe, expect, it } from 'vitest';
import { parseCondition, judgeSkill, type SkillJudgement } from '@uma/domain/conditions';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import { competitionById, index, skillsFile, withOldConditions } from './goals.ts';
import { legacyJudge, usesBasisDistance } from './legacy-judge.ts';
import { readJson, skillDetailsFile } from './load.ts';

interface GoldenConditions {
  skillIds: string[];
  cases: { eventId: string; style: string; results: string }[];
}

const golden = readJson<GoldenConditions>('fixtures/golden/conditions.json');

/** V=적합, U=확인 필요(적합 처리), u=부적합, B=금지(골든 파일 notes) */
const code = (j: SkillJudgement) =>
  j.verdict === 'banned' ? 'B' : j.verdict === 'ok' ? 'V' : j.verdict === 'dynamic' ? 'U' : 'u';

/** 먼저 발동할 분기만 따로 판정하면 불일치인 스킬 */
const leadersMismatch = (id: string, race: ReturnType<typeof raceContext>, style: RunningStyle) => {
  const skill = withOldConditions(index.byId(id)!);
  const leaders = skill.conditionGroups.filter(
    (g) => !/is_activate_other_skill_detail/.test(g.precondition + g.condition),
  );
  return (
    leaders.length > 0 &&
    leaders.length < skill.conditionGroups.length &&
    judgeSkill({ ...skill, conditionGroups: leaders }, race, style).reason === 'mismatch'
  );
};

describe('조건 판정 골든', () => {
  it('골든 스킬 목록이 새 데이터와 같다(순서 무관)', () => {
    expect([...golden.skillIds].sort()).toEqual(skillsFile.items.map((s) => s.id).sort());
  });

  for (const c of golden.cases) {
    const comp = competitionById.get(c.eventId)!;
    const style = Number(c.style) as RunningStyle;
    const race = raceContext(comp);

    it(`${c.eventId} 각질 ${c.style}: 현행 동작 재현 시 완전 일치`, () => {
      const judge = legacyJudge(comp, style);
      const out = golden.skillIds
        .map((id) => code(judge(withOldConditions(index.byId(id)!))))
        .join('');
      expect(out).toBe(c.results);
    });

    it(`${c.eventId} 각질 ${c.style}: 차이는 의도된 수정뿐`, () => {
      const diffs = { basis: 0, penalty: 0, debuff: 0, blocked: 0 };
      golden.skillIds.forEach((id, i) => {
        const skill = withOldConditions(index.byId(id)!);
        const j = judgeSkill(skill, race, style);
        const now = code(j);
        const was = c.results[i]!;
        if (now === was) return;
        if (j.reason === 'penalty' && (was === 'V' || was === 'U')) diffs.penalty++;
        else if (now === 'B' && skill.harm === 'debuff' && race.rules.banDebuffs) diffs.debuff++;
        else if (now === 'u' && was === 'U' && leadersMismatch(id, race, style)) diffs.blocked++;
        else if (usesBasisDistance(skill)) diffs.basis++;
        else throw new Error(`설명되지 않는 차이: ${id} ${skill.name} ${was} → ${now}`);
      });
      // 디버프 금지는 금지 정책이 있는 대회(cm39)에서만 생긴다
      if (!race.rules.banDebuffs) expect(diffs.debuff).toBe(0);
      expect(diffs.penalty + diffs.basis + diffs.debuff).toBeGreaterThan(0);
      expect(diffs.blocked).toBeGreaterThan(0);
    });
  }

  it('조정된 발동 조건으로 판정이 바뀌는 스킬(D358)', () => {
    const changed = golden.cases.flatMap((c) => {
      const race = raceContext(competitionById.get(c.eventId)!);
      const style = Number(c.style) as RunningStyle;
      return index.all.flatMap((s) => {
        const [was, now] = [withOldConditions(s), s].map((x) => code(judgeSkill(x, race, style)));
        return was === now ? [] : [`${c.eventId} ${style} ${s.id} ${was}→${now}`];
      });
    });
    expect(changed.sort()).toMatchInlineSnapshot(`
      [
        "cm39 1 901371 V→U",
        "cm39 1 91101411 V→U",
        "cm39 1 920411 V→U",
        "cm39 2 901371 V→U",
        "cm39 2 901451 V→U",
        "cm39 2 901491 V→U",
        "cm39 2 920171 V→U",
        "cm39 3 901371 V→U",
        "cm39 3 91101351 V→U",
        "cm39 4 901371 V→U",
        "loh12 1 91101411 V→U",
        "loh12 1 920411 V→U",
        "loh12 2 901451 V→U",
        "loh12 2 901491 V→U",
        "loh12 2 920171 V→U",
        "loh12 3 91101351 V→U",
      ]
    `);
  });

  it('대표 사례', () => {
    const cm39 = raceContext(competitionById.get('cm39')!); // 한신 잔디 2200 우 여름, 디버프 금지
    const j = (id: string, style: RunningStyle = 2) => judgeSkill(index.byId(id)!, cm39, style);
    expect(j('200011').verdict).toBe('ok'); // 시계(우) 방향◎
    expect(j('200183')).toMatchObject({ verdict: 'ng', reason: 'penalty' }); // 여름 우마무스메×(현행 V)
    expect(j('200053')).toMatchObject({ verdict: 'ng', reason: 'penalty' }); // 한신 경기장×
    expect(j('201021').verdict).toBe('banned'); // 도망 금지령: 목록 이름엔 없는 금색 디버프
    expect(j('201022').verdict).toBe('banned'); // 앞지르기 금지: 목록에 있음
    expect(j('200133').reason).toBe('mismatch'); // 근간거리×: 2200m는 비근간 → 발동 안 함(현행은 키 오타로 통과)
    expect(j('200143')).toMatchObject({ verdict: 'ng', reason: 'penalty' }); // 비근간거리×
  });

  it('출발 지연 배율(효과 10)로 자기 페널티가 되는 스킬은 게이트 난동 하나다(D151)', () => {
    const hasDelayRate = new Set(
      skillDetailsFile()
        .items.filter((d) => d.groups.some((g) => g.effects.some((e) => e.type === 10)))
        .map((d) => d.id),
    );
    // 배율을 줄이는 집중력·컨센트레이션·진화 스킬은 페널티가 아니다
    expect(hasDelayRate.size).toBeGreaterThan(1);
    expect(
      index.all.filter((s) => hasDelayRate.has(s.id) && s.harm === 'penalty').map((s) => s.id),
    ).toEqual(['200433']);
  });

  it('데이터의 모든 조건 항을 문법대로 읽는다(문법 밖 raw 항 0개)', () => {
    const raw = skillsFile.items.flatMap((s) =>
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
