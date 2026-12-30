// @vitest-environment jsdom
/** 계승 인자 선택(TRN-16)의 문구와 카드, 설정이 켜졌을 때만 보이는지 */
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { InheritAdvice, InheritEdge, InheritOffer } from '@uma/domain/training-advice';
import type * as CaptureNs from '@uma/capture';
import type { Platform } from '@uma/platform';
import { initRuntime } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { createMemoryBackend, createStorage } from '@uma/storage';
import skills from '../../../../data/generated/skills/index.json';
import { REASON_MAX } from '../advice/choice-text.ts';
import { m } from '../messages.ts';
import { InheritCard } from './InheritCard.tsx';
import { inheritView } from './view.ts';

const ready = vi.hoisted(() => ({ INHERIT_READY: true }));
vi.mock('./ready.ts', () => ready);
vi.mock('../data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    skills: signal(null),
    tiers: signal({
      byId: (id: string) => ({ id, name: `스킬${id}`, cost: 100 }),
      family: (id: string) => [id],
      lower: () => [],
    }),
    skillNames: signal([]),
    deckEvents: signal(null),
    scenarios: signal([]),
    loadFailed: signal({ base: false, events: false }),
    races: signal([]),
    loadBase: async () => {},
    loadDeckEvents: async () => {},
    titleLookup: signal(() => []),
    loadTitleLookup: () => {},
    ownerLookup: signal(null),
    loadOwnerLookup: async () => {},
    names: { card: () => undefined, support: () => undefined, supportName: () => undefined },
  };
});
vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (b: string) => b,
  frameAnalyzerClient: () => ({}),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
vi.mock('@uma/capture', async (orig) => ({
  ...(await orig<typeof CaptureNs>()),
  createCapturePipeline: () => ({
    run: () => new Promise<void>(() => {}),
    pause() {},
    resume() {},
    stop() {},
  }),
}));
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null), activeGuideTargets: signal(null) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalList: signal([]) };
});

const nameOf = (id: string) => `스킬${id}`;
const edge = (x: Partial<InheritEdge>): InheritEdge => ({
  point: 'aptitude',
  by: 1,
  more: false,
  skills: [],
  aptitudes: [],
  ...x,
});
const advice = (x: Partial<InheritAdvice> = {}): InheritAdvice => ({
  pick: null,
  why: null,
  reason: null,
  better: [[], []],
  diff: [],
  ...x,
});
const say = (reason: InheritEdge, factorRun = false, name = nameOf) =>
  inheritView(advice({ pick: 0, reason }), { nameOf: name, factorRun }).reason;

describe('이유', () => {
  it('기준마다 한 문장이다', () => {
    expect(say(edge({ aptitudes: ['middle', 'betweener'] }))).toBe(
      '목표에 쓰는 중거리·선입 적성이 더 올라요',
    );
    expect(say(edge({ point: 'key', skills: ['1'] }))).toBe("필수·공략 '스킬1' 힌트를 더 받아요");
    expect(say(edge({ point: 'core', skills: ['1', '2', '3'] }))).toBe(
      "핵심 '스킬1' 외 2개 힌트를 더 받아요",
    );
    expect(say(edge({ point: 'skill', by: 2 }), true)).toBe(
      '아직 못 받은 스킬의 힌트를 2개 더 받을 수 있어요',
    );
    expect(say(edge({ point: 'level', by: 3 }))).toBe(
      '목표에 쓰는 스킬의 힌트 Lv이 모두 더해 3 높아요',
    );
    expect(say(edge({ point: 'level', by: 3 }), true)).not.toContain('목표');
    expect(say(edge({ point: 'stat', by: 12, more: true }))).toBe(
      '목표에 모자란 스탯을 모두 더해 12 이상 더 채워요',
    );
  });
  it('실제 스킬 이름과 큰 값을 넣어도 40자 안이다', () => {
    const names = Object.fromEntries(skills.items.map((s) => [s.id, s.name]));
    const longest = Object.keys(names).sort((a, b) => names[b]!.length - names[a]!.length);
    const reasons = [
      edge({ aptitudes: ['turf', 'middle', 'betweener'] }),
      ...longest
        .slice(0, 50)
        .flatMap((id) =>
          (['key', 'core'] as const).map((point) =>
            edge({ point, skills: [id, ...longest.slice(0, 12)] }),
          ),
        ),
      ...(['skill', 'level', 'stat'] as const).map((point) => edge({ point, by: 999, more: true })),
    ];
    for (const r of reasons)
      for (const factor of [true, false])
        expect(say(r, factor, (id) => names[id]!).length).toBeLessThanOrEqual(REASON_MAX);
    for (const why of Object.values(m.inherit.why))
      expect(why.length).toBeLessThanOrEqual(REASON_MAX);
  });
  it('고르지 않은 쪽이 나은 점은 ⓘ에 적는다. 적성이 이유면 지금 적성을 모른다고 알린다', () => {
    const reason = edge({ aptitudes: ['middle'] });
    const better: InheritAdvice['better'] = [
      [reason],
      [edge({ point: 'key', by: 2 }), edge({ point: 'level', by: 3, more: true })],
    ];
    const { help, title } = inheritView(advice({ pick: 0, reason, better }), {
      nameOf,
      factorRun: false,
    });
    expect(title).toBe('후보 1');
    expect(help).toContain('후보 2가 나은 점: 필수·공략 스킬 2개, 힌트 Lv +3 이상');
    expect(help).toContain(m.inherit.help.aptitude);
  });
});

describe('카드', () => {
  afterEach(cleanup);
  it('추천과 이유가 먼저이고, 누르면 서로 다른 것만 견준다', () => {
    const view = inheritView(
      advice({
        pick: 1,
        reason: edge({ point: 'key', skills: ['1'] }),
        diff: [
          { kind: 'aptitude', key: 'turf', aim: true, values: [1, 0] },
          { kind: 'hint', skillId: '1', use: false, values: [0, null] },
        ],
      }),
      { nameOf, factorRun: false },
    );
    render(<InheritCard view={view} />);
    expect(screen.getByText('후보 2')).toBeTruthy();
    expect(screen.getByText(m.advice.pick)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '두 후보에서 다른 것 2' }));
    const rows = screen.getAllByRole('row').map((r) => [...r.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ['항목', '후보 1', '후보 2'],
      ['잔디 적성 목표', '+1', '없음'],
      ['스킬1 세지 않음', '없음', '못 읽음'],
    ]);
  });
  it('비슷하면 고르지 않고 추천 표시도 없다', () => {
    render(
      <InheritCard view={inheritView(advice({ why: 'same' }), { nameOf, factorRun: false })} />,
    );
    expect(screen.getByText('비슷함')).toBeTruthy();
    expect(screen.queryByText(m.advice.pick)).toBeNull();
  });
});

describe('앱에 보이는 때', () => {
  const offer = (...ids: string[]): InheritOffer => ({
    stats: {},
    aptitudes: [],
    hints: ids.map((skillId) => ({ skillId, levels: 1 })),
    unread: false,
  });
  beforeAll(async () => {
    const storage = createStorage(createMemoryBackend());
    const platform = {
      kind: 'web',
      capabilities: new Set(),
      has: () => false,
      info: { appVersion: '0', os: 'test' },
    } as unknown as Platform;
    initRuntime({ storage, platform });
    await storage.register((await import('../index.ts')).default.storage!);
  });
  it('구독 중을 켠 육성에서만 추천하고, 후보의 힌트를 받은 것으로 적지 않는다', async () => {
    const S = await import('../state.ts');
    const I = await import('./inherit-state.ts');
    const { activeGoalProfile } = await import('@uma/feature-goal/selectors');
    (activeGoalProfile as Signal<GoalProfile | null>).value = {
      goal: { target: {}, pace: '3', runnerCardId: null },
      race: { ground: 1, distance: 2000 },
      index: { '1': 0 },
      skills: [{ grade: 'required' }],
    } as unknown as GoalProfile;
    await S.startSession({ trainee: '100101' });
    await S.startLive({ kind: 'window', stop() {} } as unknown as CaptureNs.FrameSource);
    I.inheritOffers.value = [offer('2', '3'), offer('1')];
    expect(I.inheritNow.value).toBeNull();
    await I.setUmaPlan(true);
    expect(I.inheritNow.value).toMatchObject({ pick: 1, title: '후보 2' });
    S.setPurpose('factor');
    expect(I.inheritNow.value).toMatchObject({ pick: 0, title: '후보 1' });
    expect(S.state.value.hints).toEqual({});
    // 추천 종류를 모두 꺼도 이 설정은 따로다. [추천 보기]를 끄면 없다
    const A = await import('../advice/advice-state.ts');
    const { ADVICE_GROUPS } = await import('@uma/domain/training-advice');
    for (const g of ADVICE_GROUPS) await A.setAdviceGroup(g, false);
    expect(I.inheritNow.value).not.toBeNull();
    // 스킬 자료를 못 읽었으면 견주지 않는다
    const { tiers } = await import('../data.ts');
    const index = tiers.value;
    tiers.value = null;
    expect(I.inheritNow.value).toBeNull();
    tiers.value = index;
    expect(I.inheritNow.value).not.toBeNull();
    // 연결이 끊기면 비운다. 다시 연결해도 앞의 후보는 남지 않는다
    S.stopLive();
    expect(I.inheritNow.value).toBeNull();
    expect(I.inheritOffers.value).toBeNull();
    const { AdviceSettings } = await import('../advice/AdviceSettings.tsx');
    render(<AdviceSettings />);
    fireEvent.click(screen.getByRole('button', { name: m.advice.choose }));
    expect(screen.getByRole('switch', { name: m.inherit.setting })).toBeTruthy();
  });
});
