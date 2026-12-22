import { describe, expect, it } from 'vitest';
import type { Course } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import {
  autoFillFromGoal,
  courseLabel,
  detailChanges,
  formFromGoal,
  setCount,
  toStaminaInput,
  totalRate,
} from './model.ts';
import { DEFAULT_FORM, staminaInputSchema } from './store.ts';

const course = {
  courseKey: '10906',
  length: 2200,
  terrain: 1,
  statThresholds: [1],
  slopes: [
    { start: 0, end: 290, slope: -10000 },
    { start: 295, end: 420, slope: 20000 },
  ],
} as unknown as Course;

describe('온존 계산 입력', () => {
  it('기본값은 저장 형식에 맞다', () => {
    expect(staminaInputSchema.parse(DEFAULT_FORM)).toEqual(DEFAULT_FORM);
  });

  it('코스 경사(만분율)를 %로, 각질을 domain 값으로 바꾼다', () => {
    const i = toStaminaInput({ ...DEFAULT_FORM, pace: '2' }, course);
    expect(i.course.slopes).toEqual([
      { start: 0, end: 290, grade: -1 },
      { start: 295, end: 420, grade: 2 },
    ]);
    expect(i.course.distance).toBe(2200);
    expect(i.pace).toBe(2);
    expect(toStaminaInput({ ...DEFAULT_FORM, pace: 'escape' }, course).pace).toBe('escape');
  });

  it('목표 값: 코스·대회·마장·각질·모드·기준 스태미나와 근성만 바꾼다', () => {
    const profile = {
      goal: { pace: '2' },
      race: { competitionId: 'cm39', condition: 3 },
      course: { courseKey: '10906' },
      recovery: { referenceStamina: 1500.4, referenceGuts: 1200, conserveMode: 'extreme' },
    } as unknown as GoalProfile;
    const { form: f, courseFilled } = formFromGoal(
      { ...DEFAULT_FORM, stats: { ...DEFAULT_FORM.stats, speed: 1777 } },
      profile,
    );
    expect(courseFilled).toBe(true);
    expect(f).toMatchObject({
      courseKey: '10906',
      competitionId: 'cm39',
      condition: 3,
      pace: '2',
      mode: 'extreme',
      stats: { speed: 1777, stamina: 1500, guts: 1200 },
    });
  });

  it('목표 코스를 특정하지 못하면 코스는 그대로 두고 알린다', () => {
    const profile = {
      goal: { pace: '4' },
      race: { competitionId: null, condition: null },
      course: { courseKey: null },
      recovery: { referenceStamina: 900, referenceGuts: 600 },
    } as unknown as GoalProfile;
    const { form, courseFilled } = formFromGoal({ ...DEFAULT_FORM, courseKey: '10506' }, profile);
    expect(courseFilled).toBe(false);
    expect(form.courseKey).toBe('10506');
    expect(form.condition).toBe(DEFAULT_FORM.condition);
    expect(form.pace).toBe('4');
  });

  it('개수 표: 0이면 지우고 합계는 % 합', () => {
    const a = setCount({}, 3.5, 2);
    expect(a).toEqual({ '3.5': 2 });
    expect(setCount(a, 3.5, 0)).toEqual({});
    expect(totalRate({ '3.5': 2, '0.35': 1 })).toBe(7.35);
  });

  it('코스 이름', () => {
    const tracks = new Map([['10009', '한신']]);
    const item = { courseKey: '10906', trackId: '10009', length: 2200, terrain: 1, inout: 2 };
    expect(courseLabel(item as never, tracks, { 1: '잔디' })).toBe('한신 잔디 2200m 내');
  });
});

describe('목표 코스·각질 자동 채우기', () => {
  const profile = (over: object = {}) =>
    ({
      goal: { id: 'g1', pace: '2' },
      race: { competitionId: 'cm39', condition: 3 },
      course: { courseKey: '10906' },
      recovery: { referenceStamina: 1500, referenceGuts: 1200, conserveMode: 'extreme' },
      ...over,
    }) as unknown as GoalProfile;

  it('코스·대회·마장·각질만 채우고 스탯과 모드는 그대로 둔다', () => {
    const f = autoFillFromGoal(DEFAULT_FORM, profile())!;
    expect(f).toMatchObject({ courseKey: '10906', competitionId: 'cm39', condition: 3, pace: '2' });
    expect(f.stats).toEqual(DEFAULT_FORM.stats);
    expect(f.mode).toBe(DEFAULT_FORM.mode);
    expect(staminaInputSchema.parse(f)).toEqual(f);
  });

  it('같은 목표로는 한 번만 채워 직접 고친 값을 덮지 않고, 목표가 바뀌면 다시 채운다', () => {
    const f = { ...autoFillFromGoal(DEFAULT_FORM, profile())!, courseKey: '10606' };
    expect(autoFillFromGoal(f, profile())).toBeNull();
    expect(autoFillFromGoal(f, profile({ goal: { id: 'g1', pace: '3' } }))!.pace).toBe('3');
    expect(autoFillFromGoal(f, profile({ goal: { id: 'g2', pace: '2' } }))!.courseKey).toBe(
      '10906',
    );
    // 코스는 같고 마장 상태나 대회만 바꿔도 다시 채운다
    const race = (over: object) =>
      profile({ race: { competitionId: 'cm39', condition: 3, ...over } });
    expect(autoFillFromGoal(f, race({ condition: 4 }))!.condition).toBe(4);
    expect(autoFillFromGoal(f, race({ competitionId: 'cm12' }))!.competitionId).toBe('cm12');
    // [목표 값 넣기]로 채운 뒤에도 다시 채우지 않는다
    expect(autoFillFromGoal(formFromGoal(DEFAULT_FORM, profile()).form, profile())).toBeNull();
  });

  it('목표 코스를 찾지 못하면 채우지 않는다', () => {
    expect(autoFillFromGoal(DEFAULT_FORM, profile({ course: { courseKey: null } }))).toBeNull();
  });
});

describe('detailChanges(접힌 설정 요약)', () => {
  it('기본값이면 비고, 바꾼 것만 적는다', () => {
    expect(detailChanges(DEFAULT_FORM)).toEqual([]);
    expect(
      detailChanges({
        ...DEFAULT_FORM,
        aptitude: { distance: 'S', style: 'A' },
        mood: 0,
        recoveries: { '3.5': 1, '5.5': 1 },
        positionKeep: 'off',
        mode: 'extreme',
      }),
    ).toEqual(['거리 적성 S', '컨디션 보통', '회복 9%', '위치 잡기 끔', '극한 모드']);
  });
});
