// @vitest-environment jsdom
/** UMA ASSIST 카드(B18): 진행 탭에서 펼쳐 복사한다. 펼치기 전에는 만들지 않고, 누르기 전에는 복사하지 않는다 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { ASSIST_GUIDE, replay, type TrainingEntry } from '@uma/domain/training';
import type { TurnChoice } from '@uma/domain/training-advice';
import { toast } from '@uma/ui';
import { m } from './messages.ts';

vi.mock('./state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { state: signal(null), ptSpent: signal(false), setTurn: () => {} };
});
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    tiers: signal(null),
    skills: signal(null),
    races: signal([{ id: '7', nameKo: '청엽상' }]),
    scenarios: signal([{ id: 'mujinto', nameKo: '무인도', aliases: [] }]),
    names: { card: (id: string) => `카드${id}` },
  };
});
vi.mock('./advice/advice-state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { planNow: signal(null) };
});
vi.mock('./missing-state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { factorRun: signal(false), missingRaw: signal([]) };
});
vi.mock('./overlay-state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { gimmickNow: signal([]), carriedNow: signal(null) };
});
vi.mock('./result-factors.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    results: signal({ people: [], dropped: 0 }),
    resultTrainee: signal(null),
    resultSent: signal(false),
    sendState: signal('idle'),
    canSendFactors: () => false,
    sendFactors: async () => null,
  };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null) };
});

type Sig = { value: unknown };
type Sigs<K extends string> = Record<K, Sig>;
const S = (await import('./state.ts')) as unknown as Sigs<'state' | 'ptSpent'>;
const D = (await import('./data.ts')) as unknown as Sigs<'catalog' | 'tiers' | 'skills'>;
const A = (await import('./advice/advice-state.ts')) as unknown as Sigs<'planNow'>;
const M = (await import('./missing-state.ts')) as unknown as Sigs<'missingRaw'>;
const O = (await import('./overlay-state.ts')) as unknown as Sigs<'gimmickNow'>;
const G = (await import('@uma/feature-guides/selectors')) as unknown as Sigs<'scenarioGimmicks'>;
const { ProgressTab } = await import('./ProgressTab.tsx');
const { assistAction } = await import('./skydive-assist.ts');

const t = m.assist;
const btn = (name: string) => screen.getByRole('button', { name });
const run = (...bodies: object[]) =>
  replay(bodies.map((b, i) => ({ ...b, key: `k${i}`, at: i, seq: i + 1 }) as TrainingEntry));
const writeText = vi.fn(async (_: string) => {});
const copied = () => writeText.mock.calls.map(([x]) => x);

beforeEach(() => {
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  S.state.value = run(
    // 처음부터 본 육성
    { kind: 'deck-seen', deck: {} },
    { kind: 'deck', deck: { scenario: 'mujinto', trainee: '100101', supports: ['30001'] } },
    {
      kind: 'hud',
      dateText: '클래식급 4월 후반',
      turnsLeft: 12,
      stats: [820, 410, 600, 250, 425],
      skillPt: 340,
      moodText: '양호',
      energy: 70,
    },
  );
});
afterEach(() => {
  cleanup();
  toast.clear();
  vi.unstubAllGlobals();
  writeText.mockReset();
  for (const s of [D.catalog, D.tiers, D.skills, A.planNow, G.scenarioGimmicks]) s.value = null;
  M.missingRaw.value = O.gimmickNow.value = [];
  S.ptSpent.value = false;
});
const open = () => {
  render(<ProgressTab />);
  fireEvent.click(btn(t.title));
};

describe('UMA ASSIST 카드', () => {
  it('접혀 있고, 누르면 요약이 보이고, 보인 그대로 복사한다', async () => {
    render(<ProgressTab />);
    expect(btn(t.title).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText(t.summary)).toBeNull();
    fireEvent.click(btn(t.title));
    const shown = screen.getByLabelText(t.summary).textContent!;
    expect(shown).toContain('시나리오: 무인도');
    expect(shown).toContain('스탯: 스피드 820');
    expect(copied()).toEqual([]);
    fireEvent.click(btn(t.copy));
    await waitFor(() => expect(toast.visible.value.map((x) => x.message)).toEqual([t.copied]));
    expect(copied()).toEqual([shown]);
  });

  it('로컬 지침과 JSON을 따로 복사한다', async () => {
    open();
    fireEvent.click(btn(t.copyGuide));
    fireEvent.click(btn(t.copyJson));
    await waitFor(() => expect(copied()).toHaveLength(2));
    expect(copied()[0]).toBe(ASSIST_GUIDE);
    expect(JSON.parse(copied()[1]!)).toMatchObject({
      format: 'uma-assist',
      turns: [{ turn: 32, skillPt: 340 }],
    });
    expect(copied()[1]).not.toMatch(/100101|30001/);
  });

  it('복사하지 못하면 알린다', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    open();
    fireEvent.click(btn(t.copy));
    await waitFor(() => expect(toast.visible.value.map((x) => x.message)).toEqual([t.failed]));
  });

  it('읽은 턴이 없으면 보이지 않는다', () => {
    S.state.value = run();
    render(<ProgressTab />);
    expect(screen.queryByRole('button', { name: t.title })).toBeNull();
  });

  it('추천, 남은 힌트, 기믹을 넣는다. 지나간 힌트와 지금이 아닌 기믹은 뺀다', () => {
    D.catalog.value = { support: () => ({ type: 'wit' }) };
    D.tiers.value = {};
    D.skills.value = { byId: (id: string) => ({ name: `스킬${id}` }) };
    A.planNow.value = { pick: { kind: 'rest', why: 'energy' }, alt: null };
    M.missingRaw.value = [
      { skillId: '1', grade: 'core', gone: false },
      { skillId: '2', grade: 'core', gone: true },
    ];
    G.scenarioGimmicks.value = [
      { key: 'a', id: 'a', name: '지금 것', origin: 'default' },
      { key: 'b', id: 'b', name: '나중 것', origin: 'default' },
    ];
    O.gimmickNow.value = [{ key: 'a' }];
    open();
    const shown = screen.getByLabelText(t.summary).textContent!;
    for (const line of [
      '덱 유형: 지능 1',
      '앱의 추천: 휴식',
      '힌트: 스킬1\n',
      '지금 기믹: 지금 것',
    ])
      expect(shown).toContain(line);
  });

  it('망가진 저장 값과 자료에 없는 레이스·스킬의 id는 복사하지 않는다', async () => {
    const SECRET = 'C:\\Users\\홍길동';
    S.state.value = run(
      { kind: 'deck', deck: { supports: ['30001'] } },
      { kind: 'set-turn', turn: 32, stats: [820, 410, 600, 250, 425], skillPt: SECRET },
    );
    D.catalog.value = { support: () => ({ type: 'wit' }) };
    D.tiers.value = {};
    D.skills.value = { byId: () => undefined };
    M.missingRaw.value = [{ skillId: SECRET, grade: 'core', gone: false }];
    A.planNow.value = {
      pick: { kind: 'race', why: 'entry', raceId: SECRET, name: null },
      alt: { kind: 'race', why: 'entry', raceId: '999999', name: null },
    };
    open();
    fireEvent.click(btn(t.copy));
    fireEvent.click(btn(t.copyJson));
    await waitFor(() => expect(copied()).toHaveLength(2));
    expect(copied().join()).not.toMatch(/홍길동|999999/);
    expect(copied()[0]).toContain('스킬 Pt: 모름');
    expect(copied()[0]).toContain('앱의 추천: 출주표의 레이스\n');
    expect(JSON.parse(copied()[1]!)).toMatchObject({
      turns: [{ turn: 32, skillPt: null }],
      advice: { pick: { kind: 'race', entry: true, raceId: null } },
      hints: [],
    });
  });

  it('자료를 못 불러왔으면 남은 힌트와 기믹은 없음이 아니라 모름이다', () => {
    open();
    const shown = screen.getByLabelText(t.summary).textContent!;
    for (const line of ['힌트: 모름', '지금 기믹: 모름', '앱의 추천: 모름', '덱 유형: 모름 1'])
      expect(shown).toContain(line);
  });
});

it('추천에서 행동만 남긴다', () => {
  const of = (c: object) => assistAction(c as TurnChoice, [{ id: '7', nameKo: '청엽상' }]);
  expect(assistAction(null, [])).toBeNull();
  expect(of({ kind: 'training', facts: { stat: 'wit', failRate: 3 } })).toEqual({
    kind: 'training',
    stat: 'wit',
  });
  expect(of({ kind: 'press', stats: ['speed'], names: ['x'] })).toEqual({
    kind: 'press',
    stats: ['speed'],
  });
  expect(of({ kind: 'race', why: 'entry', raceId: '7', name: '청엽상' })).toEqual({
    kind: 'race',
    entry: true,
    raceId: '7',
    races: ['청엽상'],
  });
  expect(of({ kind: 'race', why: 'fans', names: ['청엽상'] })).toEqual({
    kind: 'race',
    entry: false,
    raceId: null,
    races: ['청엽상'],
  });
  expect(of({ kind: 'special', why: 'camp', friends: 2, gimmick: '적은 이름' })).toEqual({
    kind: 'special',
  });
});
