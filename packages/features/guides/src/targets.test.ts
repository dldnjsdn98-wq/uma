import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { GuideFile } from '@uma/schema/data';
import type { Goal } from '@uma/schema/goal';
import { guideItems } from './model.ts';
import { guideTargetsFor, hasTargets, itemTargets } from './targets.ts';

const ref = (id: string) => ({ id, name: `s${id}` });
const preset = {
  id: 'p',
  label: '편성',
  purpose: 'main',
  cards: ['1', '2', '3', '4', '5', '6'],
  rental: null,
  targets: [],
  note: null,
  source: null,
};
const group = (id: string, pace: string, extra: object = {}) => ({
  id,
  pace,
  note: null,
  source: null,
  required: [ref('10')],
  recommended: [ref('20'), { id: null, name: '모름' }],
  conditional: [ref('30'), ref('10')],
  parentSkills: [],
  presets: [],
  ...extra,
});
const runner = (cardId: string, g: string, extra: object = {}) => ({
  cardId,
  name: cardId,
  group: g,
  condition: null,
  conditionSource: null,
  presets: [preset],
  ...extra,
});
const file = (over: object) =>
  GuideFile.parse({
    schemaVersion: 3,
    key: 'cm1/a',
    eventId: 'cm1',
    kind: 'campaign',
    title: 't',
    publishedAt: null,
    checkedAt: null,
    links: [],
    scenario: null,
    groups: [],
    runners: [],
    ...over,
  });
const goal = (pace: Goal['pace'], runnerCardId: string | null = null, competitionId = 'cm1') => ({
  target: { kind: 'competition' as const, competitionId },
  pace,
  runnerCardId,
});

describe('GuideFile v3', () => {
  it('v2 파일은 빈 목표 값으로 채워 v3로 읽힌다', () => {
    const g = file({ schemaVersion: 2, groups: [group('leader', '2')] });
    expect(g.schemaVersion).toBe(3);
    expect(g.groups[0]).toMatchObject({
      stats: null,
      staminaCut: null,
      accelMin: null,
      priority: [],
    });
  });
  it('스탯은 일부만 적어도 되고 범위를 벗어나면 거부한다', () => {
    const g = file({ groups: [group('leader', '2', { stats: { speed: 1200, stamina: 900 } })] });
    expect(g.groups[0]!.stats).toEqual({
      speed: 1200,
      stamina: 900,
      power: null,
      guts: null,
      wit: null,
    });
    expect(() => file({ groups: [group('leader', '2', { stats: { speed: -1 } })] })).toThrow();
    expect(() => file({ groups: [group('leader', '2', { accelMin: 11 })] })).toThrow();
    expect(() => file({ groups: [group('leader', '2', { stats: { luck: 1 } })] })).toThrow();
  });
  it('현행 cm39 공략은 v3로 읽히고 목표 값은 비어 있다', async () => {
    const guides = await createDataClient({ fetchJson: readFromDirectory() }).guides('cm39');
    expect(guides.every((g) => g.schemaVersion === 3)).toBe(true);
    expect(guideItems(guides).map(itemTargets).some(hasTargets)).toBe(false);
  });
});

describe('itemTargets: 주자 값이 그룹 값을 덮는다', () => {
  const g = file({
    groups: [
      group('leader', '2', {
        stats: { speed: 1100, stamina: 800, wit: 1000 },
        staminaCut: 850,
        accelMin: 2,
        priority: [ref('30'), ref('20')],
      }),
    ],
    runners: [
      runner('100101', 'leader', { stats: { stamina: 950 }, accelMin: 3 }),
      runner('100201', 'leader', { priority: [ref('10')] }),
    ],
  });
  const [a, b] = guideItems([g]).map(itemTargets);
  it('스탯은 항목별, 온존 컷·가속은 값이 있을 때만 덮는다', () => {
    expect(a!.stats).toEqual({ speed: 1100, stamina: 950, power: null, guts: null, wit: 1000 });
    expect(a!.staminaCut).toBe(850);
    expect(a!.accelMin).toBe(3);
  });
  it('우선순위: 주자 목록이 있으면 그것, 없으면 그룹 목록', () => {
    expect(a!.prioritizedSkillIds).toEqual(['30', '20']);
    expect(b!.prioritizedSkillIds).toEqual(['10']);
    expect(a!.prioritySource).toBe('guide');
  });
  it('우선순위가 없으면 필수 → 추천 → 조건부 순서(id 있는 것만, 중복 없음)', () => {
    const t = itemTargets(guideItems([file({ groups: [group('leader', '2')] })])[0]!);
    expect(t.prioritizedSkillIds).toEqual(['10', '20', '30']);
    expect(t.prioritySource).toBe('lists');
    expect(hasTargets(t)).toBe(false);
  });
});

describe('guideTargetsFor(목표)', () => {
  const campaign = file({
    groups: [group('leader', '2', { staminaCut: 800 }), group('escape', 'escape')],
    runners: [
      runner('100101', 'leader', { stats: { speed: 1200 } }),
      runner('100301', 'escape', { accelMin: 1 }),
    ],
  });
  const revision = file({
    key: 'cm1/b',
    kind: 'revision',
    groups: [group('leader', '2', { accelMin: 2 })],
  });
  const guides = [campaign, revision];
  it('목표 주자의 공략을 먼저 쓴다', () => {
    const t = guideTargetsFor(guides, goal('2', '100101'))!;
    expect(t.itemId).toBe('cm1/a:100101');
    expect(t.stats.speed).toBe(1200);
    expect(t.staminaCut).toBe(800);
  });
  it('주자가 없거나 공략에 없으면 주자 한정 없는 공략, 그다음 그룹 값', () => {
    expect(guideTargetsFor(guides, goal('2'))!.itemId).toBe('cm1/b:group-leader');
    expect(guideTargetsFor([campaign], goal('2', '999999'))).toMatchObject({
      itemId: 'cm1/a:group-leader',
      staminaCut: 800,
      stats: { speed: null },
    });
  });
  it('각질·대회가 다르거나 대회 목표가 아니면 null', () => {
    expect(guideTargetsFor(guides, goal('3'))).toBeNull();
    expect(guideTargetsFor(guides, goal('2', null, 'cm2'))).toBeNull();
    expect(
      guideTargetsFor(guides, {
        target: { kind: 'race', courseKey: '10906', season: 0, weather: 0, condition: 0 },
        pace: '2',
        runnerCardId: null,
      }),
    ).toBeNull();
  });
  it('목표 값이 없는 공략만 있으면 첫 칸의 우선순위(목록 순서)', () => {
    const plain = file({ groups: [group('leader', '2')], runners: [runner('100101', 'leader')] });
    expect(guideTargetsFor([plain], goal('2'))).toMatchObject({
      itemId: 'cm1/a:group-leader',
      prioritySource: 'lists',
      prioritizedSkillIds: ['10', '20', '30'],
    });
  });
});
