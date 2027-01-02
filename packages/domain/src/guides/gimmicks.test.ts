import { describe, expect, it } from 'vitest';
import { GIMMICK_CHOICE_MAX, ScenarioGimmick, ScenarioGimmicksFile } from '@uma/schema/data';
import {
  activeGimmicks,
  deadlineLabel,
  gimmicksFor,
  isCheckedBeforeKrRelease,
  isGimmickStale,
  timingLabel,
  turnLabel,
  editFromDefault,
  gimmickKey,
  mergeGimmicks,
  EMPTY_GIMMICK_EDITS,
  type GimmickEdit,
  type GimmickEdits,
} from './gimmicks.ts';

const g = (id: string, timing: object, scenarioId = 'island') =>
  ScenarioGimmick.parse({
    id,
    scenarioId,
    name: id,
    timing,
    choices: ['a'],
    reason: '이유',
    source: 'https://example.com/x',
    checkedAt: '2026-12-01',
  });
const items = [
  g('late', { kind: 'turns', from: 40, to: 44 }),
  g('screen', { kind: 'screen', screen: 'facility' }),
  g('early', { kind: 'turns', from: 7, to: 7 }),
  g('other', { kind: 'turns', from: 1, to: 72 }, 'aoharu'),
];

describe('시나리오 기믹(GDE-04)', () => {
  it('시나리오별 시점 순(턴 → 화면)', () => {
    expect(gimmicksFor(items, 'island').map((x) => x.id)).toEqual(['early', 'late', 'screen']);
    expect(gimmicksFor(items, null)).toEqual([]);
  });
  it('지금 해당하는 기믹: 턴 범위(포함)·같은 화면, 시나리오를 모르면 없음', () => {
    const at = (
      turn: number | null,
      screen: string | null = null,
      scenarioId: string | null = 'island',
    ) => activeGimmicks(items, { scenarioId, turn, screen }).map((x) => x.id);
    expect(at(7)).toEqual(['early']);
    expect(at(44)).toEqual(['late']);
    expect(at(45)).toEqual([]);
    expect(at(null, 'facility')).toEqual(['screen']);
    expect(at(41, 'facility')).toEqual(['late', 'screen']);
    expect(at(7, null, null)).toEqual([]);
  });
  it('턴·시점 표시', () => {
    expect(turnLabel(1)).toBe('주니어 1월 전반');
    expect(turnLabel(38)).toBe('클래식 7월 후반');
    expect(turnLabel(73)).toBe('파이널즈');
    expect(timingLabel({ kind: 'turns', from: 37, to: 40 })).toBe('클래식 7월 전반 ~ 8월 후반');
    expect(timingLabel({ kind: 'turns', from: 24, to: 25 })).toBe(
      '주니어 12월 후반 ~ 클래식 1월 전반',
    );
    expect(timingLabel({ kind: 'screen', screen: 'x' })).toBeNull();
  });
  it('확인 필요: 오래됐거나 그 뒤 패치', () => {
    expect(isGimmickStale('2026-12-01', '2026-12-12')).toBe(false);
    expect(isGimmickStale('2026-01-01', '2026-12-12')).toBe(true);
    expect(isGimmickStale('2026-12-01', '2026-12-12', { lastPatch: '2026-12-05' })).toBe(true);
  });
  it('형식: 추천 1~4개, 턴 from ≤ to, 파일 안 id 중복 금지', () => {
    expect(() => g('x', { kind: 'turns', from: 5, to: 4 })).toThrow();
    const ok = (choices: string[]) => ScenarioGimmick.safeParse({ ...items[0], choices }).success;
    expect(ok([])).toBe(false);
    expect(ok(['a', 'b', 'c', 'd'])).toBe(true);
    expect(ok(['a', 'b', 'c', 'd', 'e'])).toBe(false);
    expect(ok(['가'.repeat(GIMMICK_CHOICE_MAX)])).toBe(true);
    expect(ok(['가'.repeat(GIMMICK_CHOICE_MAX + 1)])).toBe(false);
    const file = (list: object[]) =>
      ScenarioGimmicksFile.safeParse({ schemaVersion: 1, meta: { sources: [] }, items: list });
    expect(file([items[0]!, items[1]!]).success).toBe(true);
    expect(file([items[0]!, items[0]!]).success).toBe(false);
  });
});

describe('사용자 편집 합치기(GDE-04)', () => {
  const base = g('early', { kind: 'turns', from: 7, to: 7 });
  const withChoices = ScenarioGimmick.parse({ ...base, choices: ['가', '나', '다'] });
  it('편집이 없으면 기본 그대로', () => {
    const [m] = mergeGimmicks([withChoices], EMPTY_GIMMICK_EDITS);
    expect(m).toMatchObject({
      origin: 'default',
      choices: ['가', '나', '다'],
      memo: null,
      defaultChanged: false,
    });
  });
  it('순서 바꾸기·교체·추가·숨김·이유·메모', () => {
    const e = editFromDefault(withChoices);
    e.choices = [
      { text: '다', hidden: false },
      { text: '가2', hidden: false },
      { text: '나', hidden: true },
      { text: '라', hidden: false },
      { text: '  ', hidden: false },
    ];
    e.reason = '내 이유';
    e.memo = ' 메모 ';
    const edits: GimmickEdits = { edits: { [gimmickKey(withChoices)]: e }, added: [] };
    const [m] = mergeGimmicks([withChoices], edits);
    expect(m).toMatchObject({
      origin: 'edited',
      choices: ['다', '가2', '라'],
      hiddenChoices: ['나'],
      reason: '내 이유',
      memo: '메모',
      defaultChanged: false,
    });
  });
  it('이유를 비우면 기본 이유', () => {
    const e = { ...editFromDefault(withChoices), reason: '  ' };
    const [m] = mergeGimmicks([withChoices], {
      edits: { [gimmickKey(withChoices)]: e },
      added: [],
    });
    expect(m!.reason).toBe(withChoices.reason);
  });
  it('데이터가 갱신돼도 고친 값은 그대로, "기본 공략이 바뀌었어요"만', () => {
    const e = editFromDefault(withChoices);
    const newer = ScenarioGimmick.parse({ ...withChoices, choices: ['나', '가'] });
    const [m] = mergeGimmicks([newer], { edits: { [gimmickKey(newer)]: e }, added: [] });
    expect(m!.choices).toEqual(['가', '나', '다']);
    expect(m!.defaultChanged).toBe(true);
    const reasonOnly = ScenarioGimmick.parse({ ...withChoices, reason: '새 이유' });
    expect(
      mergeGimmicks([reasonOnly], { edits: { [gimmickKey(reasonOnly)]: e }, added: [] })[0]!
        .defaultChanged,
    ).toBe(true);
  });
  it('사용자 기믹을 더하고, 시점 판정에도 그대로 쓴다', () => {
    const merged = mergeGimmicks([withChoices], {
      edits: {},
      added: [
        {
          id: 'u-1',
          scenarioId: 'island',
          name: '내 기믹',
          timing: { kind: 'turns', from: 30, to: 31 },
          choices: [{ text: 'A', hidden: false }],
          reason: '',
          memo: '',
        },
      ],
    });
    expect(merged[1]).toMatchObject({ origin: 'user', source: null, choices: ['A'] });
    expect(activeGimmicks(merged, { scenarioId: 'island', turn: 31 }).map((x) => x.name)).toEqual([
      '내 기믹',
    ]);
    expect(gimmicksFor(merged, 'island').map((x) => x.id)).toEqual(['early', 'u-1']);
  });
});

describe('그 턴에 할 행동(GDE-04)', () => {
  const camp: ScenarioGimmick = {
    id: 'camp-rest',
    scenarioId: 'larc',
    name: '합숙 전 체력',
    timing: { kind: 'turns', from: 35, to: 36 },
    choices: ['외출하기', '휴식'],
    actions: [{ kind: 'outing' }, { kind: 'rest' }],
    reason: '이유',
    source: 'https://example.com/a',
    checkedAt: '2026-12-25',
  };
  const merged = (edit?: Partial<GimmickEdit>) =>
    mergeGimmicks([camp], {
      edits: edit ? { 'larc/camp-rest': { ...editFromDefault(camp), ...edit } } : {},
      added: [],
    })[0]!.actions;

  it('기본값을 넘기고, 적지 않은 기믹은 빈 목록이다', () => {
    expect(merged()).toEqual([{ kind: 'outing' }, { kind: 'rest' }]);
    const { actions: _drop, ...plain } = camp;
    expect(mergeGimmicks([plain], EMPTY_GIMMICK_EDITS)[0]!.actions).toEqual([]);
  });

  it('행동 칸이 없던 때 고친 기믹: 추천 선택이 그대로면 기본 행동, 고쳤으면 비운다', () => {
    expect(merged({ memo: '메모만' })).toEqual(camp.actions);
    const swapped = [
      { text: '휴식', hidden: false },
      { text: '외출하기', hidden: false },
    ];
    expect(merged({ choices: swapped })).toEqual([]);
    expect(merged({ choices: [{ text: '외출하기', hidden: true }, swapped[0]!] })).toEqual([]);
  });

  it('사용자가 고른 행동이 이긴다. 빈 목록은 행동 없음', () => {
    expect(merged({ actions: [{ kind: 'race' }] })).toEqual([{ kind: 'race' }]);
    expect(merged({ actions: [] })).toEqual([]);
  });

  it('형식: 화면 기믹과 3개 이상, 모르는 행동은 거부한다', () => {
    const ok = (over: object) => ScenarioGimmick.safeParse({ ...camp, ...over }).success;
    expect(ok({})).toBe(true);
    expect(ok({ actions: [{ kind: 'training', stat: 'wit' }] })).toBe(true);
    expect(ok({ actions: [] })).toBe(false);
    expect(ok({ actions: [{ kind: 'special' }] })).toBe(false);
    expect(ok({ actions: [{ kind: 'rest' }, { kind: 'outing' }, { kind: 'race' }] })).toBe(false);
    expect(ok({ timing: { kind: 'screen', screen: 'x' } })).toBe(false);
  });
});

describe('한국 출시 전에 확인한 내용(GDE-04)', () => {
  const at = (checkedAt: string, krDate: string | null, krEstimated: string | null = null) =>
    isCheckedBeforeKrRelease(checkedAt, { krDate, krEstimated });
  it('출시일(없으면 예상일)보다 먼저 확인했으면 참, 그날부터는 거짓', () => {
    expect(at('2026-12-25', null, '2027-02-17')).toBe(true);
    expect(at('2026-12-25', '2027-02-10', '2027-02-17')).toBe(true);
    expect(at('2027-02-10', '2027-02-10', '2027-02-17')).toBe(false);
    expect(at('2026-12-14', '2026-10-16')).toBe(false);
  });
  it('출시일을 모르면 나오지 않은 것으로 본다', () => {
    expect(at('2026-12-25', null)).toBe(true);
  });
});

describe('마감이 있는 조건(deadline)', () => {
  const fans = { ...g('fans', { kind: 'turns', from: 41, to: 51 }), deadline: true as const };
  it('마감은 timing.to이고 화면 기믹에는 쓰지 않는다', () => {
    expect(ScenarioGimmick.safeParse(fans).success).toBe(true);
    const screen = { ...fans, timing: { kind: 'screen', screen: 'x' } };
    expect(ScenarioGimmick.safeParse(screen).success).toBe(false);
    expect(deadlineLabel(fans.timing)).toBe('시니어 2월 전반까지');
  });
  it('사용자가 고치면 고친 내용이 보이게 보통 카드가 된다', () => {
    expect(mergeGimmicks([fans], EMPTY_GIMMICK_EDITS)[0]!.deadline).toBe(true);
    const edits = { edits: { [gimmickKey(fans)]: editFromDefault(fans) }, added: [] };
    expect(mergeGimmicks([fans], edits)[0]!.deadline).toBeUndefined();
  });
});
