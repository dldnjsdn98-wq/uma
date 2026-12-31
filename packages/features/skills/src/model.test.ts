import { describe, expect, it } from 'vitest';
import { buildSkillIndex } from '@uma/domain/skills';
import { buildGoalProfile } from '@uma/domain/goal';
import type { Goal } from '@uma/schema/goal';
import type { Competition, SkillIndexFile } from '@uma/schema/data';
import { factorColor, factorEffectLines } from './factor-model.ts';
import {
  activeRace,
  DEFAULT_FILTERS,
  defaultCompetition,
  filterRows,
  judgeRows,
  skillSourceLinks,
  withMarks,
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

describe('현재 목표(T06) 연동', () => {
  const goal = (competitionId: string, pace: Goal['pace']): Goal => ({
    id: `g-${competitionId}`,
    name: `목표 ${competitionId}`,
    target: { kind: 'competition', competitionId },
    pace,
    runnerCardId: null,
    adjustments: { required: [], excluded: [], weights: {} },
    balance: null,
    valuator: 'auto',
    createdAt: '',
    updatedAt: '',
  });
  const left = [
    ...comps,
    comp('left', '2027-01-10', '2027-01-16', { turn: 2, courseKey: '10101' }),
  ];
  const profile = (id: string, pace: Goal['pace']) =>
    buildGoalProfile(goal(id, pace), {
      skills: index.all,
      details: new Map(),
      competitions: left,
      course: null,
      margins: null,
    });

  it('목표가 있으면 화면의 임시 선택 대신 목표의 대회·각질로 판정한다', () => {
    const race = activeRace(
      prefs({ raceId: 'a', pace: '2' }),
      left,
      '2026-11-15',
      profile('left', '4'),
    )!;
    expect(race.goal?.name).toBe('목표 left');
    expect(race.competition?.id).toBe('left');
    expect(race.pace).toBe('4');
    expect(race.courseKey).toBe('10101');
    expect(race.context.turn).toBe(2);
  });

  it('목표를 바꾸면 판정이 바로 바뀐다(GOAL 완료 기준 4)', () => {
    const verdict = (g: ReturnType<typeof profile>, id: string) => {
      const race = activeRace(prefs(), left, '2026-11-15', g)!;
      return withMarks(judgeRows(index, race), prefs().base).find((r) => r.id === id)!.judgement
        .verdict;
    };
    const rightTurn = profile('a', '2');
    const leftTurn = profile('left', '2');
    expect(verdict(rightTurn, '1')).toBe('ok');
    expect(verdict(rightTurn, '2')).toBe('ng');
    expect(verdict(leftTurn, '1')).toBe('ng');
    expect(verdict(leftTurn, '2')).toBe('ok');
    // 목표가 없으면 다시 임시 선택
    expect(activeRace(prefs({ raceId: 'a' }), left, '2026-11-15', null)!.goal).toBeNull();
  });
});

describe('목록', () => {
  it('레이스 중 조건이 남은 스킬에만 남은 조건을 붙인다(SKL-02)', () => {
    const race = activeRace(prefs({ raceId: 'b' }), comps, '2026-11-15')!;
    const rows = withMarks(judgeRows(index, race), { bookmarks: [], required: [] });
    const of = (id: string) => rows.find((r) => r.id === id)!;
    expect(of('3').remaining).toEqual({
      label: '코너 발동',
      details: ['코너 번호(0=직선) ≠ 0'],
      basis: 'race',
    });
    expect(of('4').remaining?.label).toBe('항상 발동');
    expect(of('1').judgement.verdict).toBe('ok');
    expect(of('1').remaining).toBeNull();
    expect(of('2').remaining).toBeNull();
  });
  const race = activeRace(prefs(), comps, '2026-11-15')!;
  const rows = withMarks(judgeRows(index, race), { bookmarks: ['2'], required: ['3'] });

  it('판정·표시 플래그', () => {
    const by = (id: string) => rows.find((r) => r.id === id)!;
    expect(by('1').judgement.verdict).toBe('ok');
    expect(by('2').judgement.verdict).toBe('ng');
    expect(by('3')).toMatchObject({ required: true, guide: true });
    expect(by('2').bookmarked).toBe(true);
  });

  it('목표 가치가 있으면 추천순이 그 값을 따른다(UIUX #15)', () => {
    const valued = withMarks(
      judgeRows(index, race),
      { bookmarks: [], required: [] },
      new Map([
        ['3', 5],
        ['1', 1],
      ]),
    );
    expect(valued.find((r) => r.id === '3')!.value).toBe(5);
    expect(valued.find((r) => r.id === '2')!.value).toBeNull();
    expect(filterRows(valued, DEFAULT_FILTERS).map((r) => r.id)).toEqual(['3', '1', '2']);
    const plain = withMarks(judgeRows(index, race), { bookmarks: [], required: [] });
    expect(plain.every((r) => r.value === null && r.eventOnly === false)).toBe(true);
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

describe('출처 링크(SKL-04)', () => {
  const meta = {
    sources: [
      {
        name: 'GameTora 스킬',
        url: 'https://gametora.com/ko/umamusume/skills',
        checkedAt: '2026-10-26',
      },
      { name: '같은 주소', url: 'https://gametora.com/ko/umamusume/skills' },
      { name: '주소 없음' },
      { name: '웹 주소 아님', url: 'javascript:alert(1)' },
    ],
  };
  const banned = comp('cm', '2026-11-13', '2026-11-19', {
    source: 'https://example.com/cm',
    banPolicy: {
      name: '디버프 없음',
      source: 'https://example.com/ban',
      checkedAt: '2026-10-28',
      inheritedOnly: [],
      exemptOriginalUniqueAndEvolution: true,
      notice: null,
    },
  });

  it('데이터 출처: http(s)만, 같은 주소는 한 번', () => {
    expect(skillSourceLinks(meta, null, false, '금지')).toEqual([
      {
        label: 'GameTora 스킬',
        url: 'https://gametora.com/ko/umamusume/skills',
        checkedAt: '2026-10-26',
      },
    ]);
  });

  it('금지 스킬이면 공식 금지 안내를 먼저, 정책 출처가 없으면 대회 출처', () => {
    expect(skillSourceLinks(meta, banned, true, '금지')[0]).toEqual({
      label: '금지',
      url: 'https://example.com/ban',
      checkedAt: '2026-10-28',
    });
    const noPolicySource = { ...banned, banPolicy: { ...banned.banPolicy!, source: null } };
    expect(skillSourceLinks(meta, noPolicySource, true, '금지')[0]!.url).toBe(
      'https://example.com/cm',
    );
    expect(skillSourceLinks(meta, banned, false, '금지')).toHaveLength(1);
    expect(skillSourceLinks(null, null, false, '금지')).toEqual([]);
  });
});
