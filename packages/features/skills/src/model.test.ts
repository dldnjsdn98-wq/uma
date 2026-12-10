import { describe, expect, it } from 'vitest';
import { buildSkillIndex } from '@uma/domain/skills';
import type { Competition, SkillIndexFile } from '@uma/schema/data';
import {
  activeRace,
  buildRows,
  DEFAULT_FILTERS,
  defaultCompetition,
  factorColor,
  factorEffectLines,
  filterRows,
} from './model.ts';
import { prefsStore, toggleId, type SkillPrefs } from './store.ts';

const comp = (
  id: string,
  start: string,
  end: string,
  o: Partial<Competition> = {},
): Competition => ({
  id,
  kind: 'cm',
  name: id,
  status: 'confirmed',
  dates: { krDate: start, krEstimated: null, jpDate: null },
  endKr: end,
  courseKey: '10906',
  trackId: '10009',
  trackName: '한신',
  distance: 2200,
  ground: 1,
  turn: 1,
  season: 2,
  weather: 1,
  condition: 1,
  banned: [],
  banPolicy: null,
  recommendedByStyle: {},
  note: null,
  guideNote: null,
  source: null,
  guideUrl: null,
  ...o,
});
const comps = [
  comp('a', '2026-10-01', '2026-10-07'),
  comp('b', '2026-11-13', '2026-11-19', { recommendedByStyle: { '2': ['코너 회복○'] } }),
  comp('c', '2026-12-20', '2026-12-26'),
];

const item = (id: string, name: string, condition: string, o: object = {}) => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: null,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [{ precondition: '', condition }],
  hintSupports: [],
  eventSupports: [],
  ...o,
});
const index = buildSkillIndex({
  schemaVersion: 1,
  meta: { sources: [] },
  items: [
    item('1', '시계(우) 방향◎', 'rotation==1'),
    item('2', '반시계(좌) 방향◎', 'rotation==2'),
    item('3', '코너 회복○', 'corner!=0'),
    item('4', '미확인 스킬', 'always==1', { localized: false }),
  ],
} as SkillIndexFile);
const prefs = (o: Partial<SkillPrefs> = {}): SkillPrefs => ({ ...prefsStore.defaults(), ...o });

describe('대회 선택', () => {
  it('진행 중 → 다음 → 최근', () => {
    expect(defaultCompetition(comps, '2026-11-15')!.id).toBe('b');
    expect(defaultCompetition(comps, '2026-11-01')!.id).toBe('b');
    expect(defaultCompetition(comps, '2027-01-01')!.id).toBe('c');
    expect(defaultCompetition([], '2027-01-01')).toBeNull();
  });
  it('고른 대회 / 직접 입력', () => {
    expect(activeRace(prefs({ raceId: 'a' }), comps, '2026-11-15')!.competition!.id).toBe('a');
    const custom = activeRace(
      prefs({ useCustom: true, custom: { ...prefs().custom, turn: 2, banned: ['x'] } }),
      comps,
      '2026-11-15',
    )!;
    expect(custom.competition).toBeNull();
    expect(custom.context).toMatchObject({ turn: 2, trackId: null });
    expect(custom.context.rules.policy).toBeNull();
  });
});

describe('목록', () => {
  const race = activeRace(prefs(), comps, '2026-11-15')!;
  const rows = buildRows(index, race, prefs({ bookmarks: ['2'], required: ['3'] }));

  it('판정·표시 플래그', () => {
    const by = (id: string) => rows.find((r) => r.id === id)!;
    expect(by('1').judgement.verdict).toBe('ok');
    expect(by('2').judgement.verdict).toBe('ng');
    expect(by('3')).toMatchObject({ required: true, guide: true });
    expect(by('2').bookmarked).toBe(true);
  });

  it('필터: 한국어 미확인 기본 숨김, 적합만, 북마크·필수, 검색', () => {
    const ids = (f = {}) => filterRows(rows, { ...DEFAULT_FILTERS, ...f }).map((r) => r.id);
    expect(ids()).toEqual(['3', '1', '2']); // 추천순: 적합(필수 먼저) → 불일치
    expect(ids({ includeUnlocalized: true })).toContain('4');
    expect(ids({ suitableOnly: true })).toEqual(['3', '1']);
    expect(ids({ savedOnly: true })).toEqual(['3', '2']);
    expect(ids({ query: '반시계' })).toEqual(['2']);
    expect(ids({ query: '시계우방향' })).toEqual(['1']);
  });
});

describe('기타', () => {
  it('toggleId', () => {
    expect(toggleId(['1', '2'], '3', true)).toEqual(['1', '2', '3']);
    expect(toggleId(['1', '2'], '1', false)).toEqual(['2']);
    expect(toggleId(['1'], '1', true)).toEqual(['1']);
  });
  it('인자 효과 문장·색', () => {
    expect(
      factorEffectLines(
        [
          { type: 1, value1: [1, 1, 2], value2: [] },
          { type: 41, value1: [1], value2: [1, 2] },
        ],
        (id) => index.byId(id)?.name,
      ),
    ).toEqual(['스피드 +1, 2', '시계(우) 방향◎ 힌트 Lv 1, 2']);
    expect(factorColor({ kind: 'pink', category: '적인자' })).toBe('red');
    expect(factorColor({ kind: 'other', category: '녹인자' })).toBe('green');
    expect(factorColor({ kind: 'race', category: '경기장' })).toBeUndefined();
  });
  it('store 기본값은 스키마를 통과', () => {
    expect(prefsStore.schema.safeParse(prefsStore.defaults()).success).toBe(true);
  });
});
