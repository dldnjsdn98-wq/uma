/** 다른 주자를 볼 때의 공략(RUN-03, T27 ③). 실제 cm40 선입 공략 두 개로 본다 */
import { describe, expect, it } from 'vitest';
import type { GuideFile } from '@uma/schema/data';
import { analyzeRunner, runnerGuideOf } from '@uma/domain/runner-analysis';
import {
  contextOf,
  goalOf,
  guides,
  index,
  profileOf,
  runnerOf,
  GIFTED,
  STILL,
  URGE,
} from './runner-data.ts';

/** 공략에 주자 칸이 없는 카드 */
const OTHER = '100101';
/** 공략의 필수에 없는 스킬(톱기어) */
const PICKED = '202451';
const file = (key: string) => guides.filter((g) => g.key === key);
const analyze = (
  files: readonly GuideFile[],
  goalCard: string | null,
  cardId: string | null,
  adjustments = goalOf().adjustments,
) => {
  const profile = profileOf(goalOf({ runnerCardId: goalCard, adjustments }), files);
  return analyzeRunner(runnerOf({ cardId }), contextOf(profile, cardId, files));
};
const wanted = (a: ReturnType<typeof analyzeRunner>) =>
  a.missing.map((s) => [s.skillId, s.grade, s.trigger]);

describe.each(['cm40/campaign', 'cm40/youtube'])('%s', (key) => {
  const files = file(key);

  it('다른 주자는 그 주자가 목표의 주자였을 때와 핵심이 같다', () => {
    for (const [goalCard, cardId, kind] of [
      [STILL, OTHER, 'common'],
      [OTHER, STILL, 'own'],
      [null, STILL, 'own'],
    ] as const) {
      const a = analyze(files, goalCard, cardId);
      const self = analyze(files, cardId, cardId);
      expect(a.guideKind).toBe(kind);
      expect(a.coverage).toEqual(self.coverage);
      expect(new Set(wanted(a).map(String))).toEqual(new Set(wanted(self).map(String)));
    }
  });

  it('같은 주자, 같은 목록을 쓰는 주자, 카드를 모르는 주자는 목표의 등급 그대로다', () => {
    const profile = profileOf(goalOf(), files);
    expect(runnerGuideOf(files, profile, STILL)).toBeNull();
    expect(runnerGuideOf(files, profile, null)).toBeNull();
    expect(runnerGuideOf([], profile, OTHER)).toBeNull();
    const common = profileOf(goalOf({ runnerCardId: null }), files);
    expect(runnerGuideOf(files, common, OTHER)).toBeNull();
  });
});

describe('디시 공략', () => {
  const files = file('cm40/campaign');

  it('전용 목록에만 있는 충동은 빠지고, 공통에도 있는 스킬은 남는다', () => {
    const ids = analyze(files, STILL, OTHER).missing.map((s) => s.skillId);
    const before = analyzeRunner(
      runnerOf({ cardId: OTHER }),
      contextOf(profileOf(goalOf(), files), OTHER),
    ).missing.map((s) => s.skillId);
    expect(before).toContain(URGE);
    expect(ids).not.toContain(URGE);
    expect(ids.filter((id) => before.includes(id)).length).toBeGreaterThan(20);
  });

  it('직접 정한 필수는 공략과 관계없이 남고, 제외한 스킬은 나오지 않는다', () => {
    const [cut] = analyze(files, STILL, OTHER).missing.map((s) => s.skillId);
    const a = analyze(files, STILL, OTHER, { required: [PICKED], excluded: [cut!], weights: {} });
    expect(a.missing.find((s) => s.skillId === PICKED)?.grade).toBe('required');
    expect(a.missing.map((s) => s.skillId)).not.toContain(cut);
  });

  it('맞는 공략이 없으면 공략 없이 고른 것과 같다(대회 추천 스킬만 빠진다)', () => {
    // 전용 우선순위를 주자 칸에만 두고 그룹의 목록을 비운 공략
    const [guide] = files;
    const still = guide!.groups.find((g) => g.id === 'stalker-still')!;
    const only: GuideFile = {
      ...guide!,
      groups: [{ ...still, priority: [], required: [], recommended: [], conditional: [] }],
      runners: [{ ...guide!.runners[0]!, priority: still.priority }],
    };
    const a = analyze([only], STILL, OTHER);
    const none = analyze([], OTHER, OTHER);
    expect(a.guideKind).toBe('none');
    expect(none.missing.map((s) => s.skillId)).toEqual(
      expect.arrayContaining(a.missing.map((s) => s.skillId)),
    );
    expect(a.coverage.core.total).toBeGreaterThan(0);
    expect(a.coverage.core.total).toBeLessThanOrEqual(none.coverage.core.total);
  });
});

describe('공략을 목표로 쓰면 목표의 필수에 들어가는 스킬(D388)', () => {
  const files = file('cm40/campaign');
  /** [목표로 쓰기]가 넣는 필수: 스틸 인 러브 그룹의 필수 */
  const fromGuide = files[0]!.groups
    .find((g) => g.id === 'stalker-still')!
    .required.flatMap((x) => x.id ?? []);
  const adjustments = { required: fromGuide, excluded: [], weights: {} };
  const required = (a: ReturnType<typeof analyzeRunner>) =>
    a.missing.filter((s) => s.grade === 'required' || s.trigger).map((s) => s.skillId);

  it('목표 주자만 배우는 충동은 다른 주자의 필수가 아니고, 나머지 필수는 남는다', () => {
    expect(fromGuide).toContain(URGE);
    const a = analyze(files, STILL, OTHER, adjustments);
    expect(a.missing.map((s) => s.skillId)).not.toContain(URGE);
    // 달려 내려가기, 천부적인 재능(하위인 정점을 향해와 합침)
    expect(a.coverage.required).toEqual({ have: 0, total: 2 });
    expect(required(a)).toEqual(expect.arrayContaining(['203322', GIFTED]));
    // 다른 공략을 골라 두었어도 같은 대회·각질 공략의 필수로 본다
    const other = analyze(
      guides.filter((g) => g.eventId === 'cm40').reverse(),
      STILL,
      OTHER,
      adjustments,
    );
    expect(other.missing.map((s) => s.skillId)).not.toContain(URGE);
  });

  it('목표의 주자에게는 그대로 필수고, 카드를 모르는 주자도 그대로다', () => {
    expect(required(analyze(files, STILL, STILL, adjustments))).toContain(URGE);
    expect(required(analyze(files, STILL, null, adjustments))).toContain(URGE);
  });

  it('공략에 없는 필수는 사용자가 넣은 것이라 목표 주자만 배우는 스킬이어도 남는다', () => {
    const own = files.map((g) => ({
      ...g,
      groups: g.groups.map((x) => ({ ...x, required: x.required.filter((s) => s.id !== URGE) })),
    }));
    expect(required(analyze(own, STILL, OTHER, adjustments))).toContain(URGE);
  });
});

describe('판정의 분모와 챙길 것의 목록(D402)', () => {
  const required = file('cm40/campaign')[0]!
    .groups.find((g) => g.id === 'stalker-still')!
    .required.flatMap((x) => x.id ?? []);

  it.each([
    ['cm40/campaign', STILL],
    ['cm40/campaign', OTHER],
    ['cm40/youtube', OTHER],
    [null, OTHER],
  ])('%s, %s: 무엇을 가졌든 분모 − 보유 = 목록의 개수이고, 분모는 같다', (key, cardId) => {
    const files = key ? file(key) : [];
    const profile = profileOf(
      goalOf({ adjustments: { required, excluded: [], weights: {} } }),
      files,
    );
    const ctx = contextOf(profile, cardId, files);
    const run = (skillIds: string[]) => analyzeRunner(runnerOf({ cardId, skillIds }), ctx);
    const wantedIds = profile.skills
      .filter((v) => v.grade === 'required' || v.grade === 'core')
      .map((v) => v.skillId);
    const lowers = wantedIds.flatMap((id) => index.lower(id).slice(0, 1));
    const totals = new Set<string>();
    for (const owned of [
      [],
      wantedIds,
      lowers,
      wantedIds.filter((_, i) => i % 2 === 0),
      wantedIds.filter((_, i) => i % 3 === 0),
      ...wantedIds.map((id) => [id]),
    ]) {
      const { coverage, missing } = run(owned);
      for (const grade of ['required', 'core'] as const)
        expect(coverage[grade].total - coverage[grade].have).toBe(
          missing.filter((s) => s.grade === grade).length,
        );
      totals.add(`${coverage.required.total}/${coverage.core.total}`);
    }
    expect([...totals]).toHaveLength(1);
  });
});
