// @vitest-environment jsdom
/** 못 받은 힌트(TRN-14): 실제 자료로 만든 목록, 어느 덱에서 빼는지, 오버레이 칸의 접기·펼치기 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import {
  buildEventIndex,
  buildSkillDictionary,
  replay,
  type TrainingEntry,
  type TrainingEntryBody,
} from '@uma/domain/training';
import {
  SkillDetailsFile,
  SkillIndexFile,
  SupportsFile,
  TrainingEventsFile,
} from '@uma/schema/data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as OverlayStateNs from './overlay-state.ts';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../../data/generated', path), 'utf8'));

vi.mock('./state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeId: signal('r1'),
    state: signal(null),
    live: signal(null),
    liveDiag: signal(null),
    myEventIndex: signal(null),
    paused: signal(false),
    screenKind: signal(null),
    settings: signal({ value: {} }),
  };
});
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    catalog: signal(null),
    deckEvents: signal(null),
    scenarios: signal([]),
    skills: signal(null),
    tiers: signal(null),
    names: { support: (id: string) => `카드${id}`, card: (id: string) => `육성마${id}` },
  };
});
vi.mock('./advice/advice-state.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { adviceNow: signal([]), compareNow: signal(null) };
});
vi.mock('./frame-watch.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { cover: signal(null), eventHeld: signal(false) };
});
vi.mock('@uma/feature-factors/selectors', () => ({ factorIndividuals: { byId: () => undefined } }));
vi.mock('@uma/feature-guides/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { scenarioGimmicks: signal(null) };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});
vi.mock('@uma/feature-deck/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    deckSelection: signal(null),
    factorExcluded: signal(null),
    skillsFromMain: signal(null),
  };
});

type Sig = { value: unknown };
const S = (await import('./state.ts')) as unknown as Record<'state' | 'activeId', Sig>;
const D = (await import('./data.ts')) as unknown as Record<'catalog' | 'deckEvents' | 'tiers', Sig>;
const deck = (await import('@uma/feature-deck/selectors')) as unknown as Record<
  'deckSelection' | 'factorExcluded' | 'skillsFromMain',
  Sig
>;
const O: typeof OverlayStateNs = await import('./overlay-state.ts');
const { OverlayView } = await import('./Overlay.tsx');
const { m } = await import('./messages.ts');
const { missingHintViews } = await import('./missing-view.ts');

const DECK = ['30179', '30032', '30215', '30257', '30081', '30002'];
const supports = new Map(
  SupportsFile.parse(read('supports.json')).items.map((s) => [s.id, s] as const),
);
const skillFile = SkillIndexFile.parse(read('skills/index.json'));
const index: SkillIndex = buildSkillIndex(
  skillFile,
  SkillDetailsFile.parse(read('skills/details.json')),
);
const dict = buildSkillDictionary(
  skillFile.items.map((s) => ({ id: s.id, name: s.name, cost: s.cost })),
);
const events = buildEventIndex({
  supports: DECK.map((id) => ({
    id,
    file: TrainingEventsFile.parse(read(`events/support/${id}.json`)),
  })),
});
const run = (...more: TrainingEntryBody[]) => {
  S.state.value = replay(
    [{ kind: 'deck' as const, deck: { supports: DECK } }, ...more].map(
      (b, i) => ({ ...b, key: `k${i}`, at: i, seq: i + 1 }) as TrainingEntry,
    ),
    { events, skills: dict },
  );
  return O.missingNow.value;
};

beforeEach(() => {
  D.catalog.value = { support: (id: string) => supports.get(id), card: () => undefined };
  D.tiers.value = index;
  D.deckEvents.value = { index: events, attribution: null };
  deck.deckSelection.value = null;
  deck.factorExcluded.value = null;
  deck.skillsFromMain.value = null;
});
afterEach(cleanup);

/** 덱이 주는 스킬(중복·약점 스킬 뺌) */
const all = [
  ...new Set(
    DECK.flatMap((id) => [...supports.get(id)!.hintSkills, ...supports.get(id)!.eventSkills]),
  ),
].filter((id) => index.byId(id)!.harm !== 'penalty');

describe('실제 자료의 6장 덱', () => {
  it('처음에는 카드가 주는 스킬 전부, 받을 때마다 하나씩 줄어든다', () => {
    const rows = run();
    expect(all.length).toBeGreaterThan(30);
    expect(rows).toHaveLength(all.length);
    expect(rows.every((r) => r.ways.length && !r.gone && r.cards.length)).toBe(true);
    expect(run({ kind: 'set-hint', skillId: all[0]!, hintLv: 1 })).toHaveLength(all.length - 1);
  });

  it('상대를 늦추는 스킬은 남긴다', () => {
    const debuff = all.filter((id) => index.byId(id)!.harm === 'debuff');
    expect(debuff.map((id) => index.byId(id)!.name)).toContain('도주 주저');
    const names = run().map((r) => r.name);
    for (const id of debuff) expect(names).toContain(index.byId(id)!.name);
  });

  it('[빼기]는 인자작 덱일 때만 듣는다', () => {
    const id = supports.get('30179')!.hintSkills[0]!;
    const name = index.byId(id)!.name;
    deck.factorExcluded.value = { goalId: 'g', skillIds: new Set([id]) };
    const has = () => run().some((r) => r.name === name);
    expect(has()).toBe(true);
    const none = [null, null, null, null, null, null];
    deck.deckSelection.value = { mainDeck: DECK, factorDeck: none };
    expect(has()).toBe(true);
    deck.deckSelection.value = { mainDeck: none, factorDeck: [...DECK].reverse() };
    expect(has()).toBe(false);
  });

  it('인자작이면 본육성에서 얻는 스킬을 아래로 내리고 표시한다. 추천이 쓰는 목록은 그대로다(T27)', async () => {
    const { missingRaw } = await import('./missing-state.ts');
    const before = run();
    const raw = missingRaw.value;
    const lowered = [raw[0]!, raw[4]!].map((x) => x.skillId);
    deck.skillsFromMain.value = new Set([...lowered, '없는 스킬']);
    // 본육성이거나 어느 쪽인지 모르면 전과 같다
    expect(run()).toEqual(before);
    expect(run({ kind: 'set-purpose', purpose: 'main' })).toEqual(before);
    const after = run({ kind: 'set-purpose', purpose: 'factor' });
    expect(after.slice(-2)).toEqual([before[0], before[4]].map((x) => ({ ...x, fromMain: true })));
    expect(after.slice(0, -2)).toEqual(before.filter((_, i) => i !== 0 && i !== 4));
    expect(missingRaw.value).toEqual(raw);
    deck.skillsFromMain.value = null;
    expect(run({ kind: 'set-purpose', purpose: 'factor' })).toEqual(before);
  });

  it('도감을 아직 못 읽었거나 연 기록이 없으면 비운다', () => {
    D.tiers.value = null;
    expect(run()).toEqual([]);
    D.tiers.value = index;
    S.activeId.value = null;
    expect(O.missingNow.value).toEqual([]);
    S.activeId.value = 'r1';
  });
});

it('순서: 정한 선택지 → 필수·핵심 → 나머지 → 본육성에서 얻음 → 지나감(T27)', () => {
  const x = (skillId: string, over: object = {}) => ({
    skillId,
    cards: [],
    training: true,
    event: false,
    gone: false,
    planned: false,
    grade: null,
    ...over,
  });
  const list = [
    x('정함', { planned: true }),
    x('핵심 겹침', { grade: 'core' }),
    x('핵심', { grade: 'core' }),
    x('겹침'),
    x('나머지'),
    x('지나간 겹침', { gone: true }),
    x('지나감', { gone: true }),
  ] as never;
  const both = new Set(['정함', '핵심 겹침', '겹침', '지나간 겹침']);
  const got = missingHintViews(list, (id) => id, null, both);
  expect(got.map((r) => r.name)).toEqual([
    '정함',
    '핵심',
    '나머지',
    '핵심 겹침',
    '겹침',
    '지나간 겹침',
    '지나감',
  ]);
  expect(got.filter((r) => r.fromMain).map((r) => r.name)).toEqual([
    '정함',
    '핵심 겹침',
    '겹침',
    '지나간 겹침',
  ]);
});

describe('오버레이 칸', () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      name: `스킬 ${i + 1}`,
      cards: ['카드 A', '카드 B'],
      ways: ['training' as const],
      gone: false,
      planned: i === 0,
      important: false,
    }));
  const snap = (missing: ReturnType<typeof rows>, turn = 1) =>
    ({
      v: 1,
      live: 'on',
      turn: {
        label: `턴 ${turn}`,
        stats: [],
        skillPt: null,
        mood: null,
        energy: null,
        turnsLeft: null,
      },
      event: null,
      hints: [],
      missing,
      remaining: [],
      attribution: null,
    }) as never;
  const view = (s: never) => <OverlayView snap={s} clickThrough={false} />;
  const shown = () => screen.queryAllByText(/^스킬 \d+$/).length;

  const unfold = (n: number) =>
    fireEvent.click(screen.getByRole('button', { name: `${m.missing.title} ${n}개` }));

  it('접힌 채 개수만 보이고, 펼치면 세 줄, [모두 보기]면 전부다. 턴이 바뀌어도 펼친 채로 둔다', () => {
    const { rerender } = render(view(snap(rows(5))));
    expect(shown()).toBe(0);
    unfold(5);
    expect(shown()).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: m.missing.more }));
    expect(shown()).toBe(5);
    rerender(view(snap(rows(4), 2)));
    expect(shown()).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: m.missing.less }));
    expect(shown()).toBe(3);
  });

  it('본육성에서 얻는 것은 표시하고 제목의 개수에서 뺀다. 정한 선택지의 것은 센다(T27)', () => {
    const list = rows(5).map((r, i) => (i === 0 || i > 2 ? { ...r, fromMain: true } : r));
    render(view(snap(list as never)));
    unfold(3);
    fireEvent.click(screen.getByRole('button', { name: m.missing.more }));
    expect(shown()).toBe(5);
    expect(screen.getAllByText(m.missing.fromMain)).toHaveLength(3);
    expect(screen.getByText(new RegExp(m.missing.fromMainHelp))).toBeTruthy();
  });

  it('세 줄 이하면 펼치는 단추가 없고, 없으면 칸도 없다', () => {
    const { rerender } = render(view(snap(rows(3))));
    unfold(3);
    expect(shown()).toBe(3);
    expect(screen.queryByRole('button', { name: m.missing.more })).toBeNull();
    rerender(view({ ...(snap([]) as object), missing: undefined } as never));
    expect(screen.queryByRole('region', { name: m.missing.title })).toBeNull();
  });
});
