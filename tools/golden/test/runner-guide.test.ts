/** 다른 주자를 볼 때의 공략(RUN-03, T27 ③). 실제 cm40 선입 공략 두 개로 본다 */
import { describe, expect, it } from 'vitest';
import type { GuideFile } from '@uma/schema/data';
import { analyzeRunner, runnerGuideOf } from '@uma/domain/runner-analysis';
import { contextOf, goalOf, guides, profileOf, runnerOf, STILL, URGE } from './runner-data.ts';

/** 공략에 주자 칸이 없는 카드 */
const OTHER = '100101';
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
    const a = analyze(files, STILL, OTHER, { required: [URGE], excluded: [cut!], weights: {} });
    expect(a.missing.find((s) => s.skillId === URGE)?.grade).toBe('required');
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
