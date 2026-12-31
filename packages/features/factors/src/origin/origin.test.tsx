// @vitest-environment jsdom
/** 개체 화면의 키운 정보·출처·겹침(FAC-12). 데이터와 목표·덱은 가짜, 저장소는 메모리 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { signal } from '@preact/signals';
import { buildFactorCatalog } from '@uma/domain/factors';
import { initRuntime, intents, startFeatures } from '@uma/runtime';
import type { SkillIndexItem } from '@uma/schema/data';

const world = vi.hoisted(() => ({
  profile: null as unknown as { value: unknown },
  deck: null as unknown as { value: unknown },
  adjustments: null as unknown as { value: unknown },
  excluded: null as unknown as { value: unknown },
}));

const skill = (id: string, name: string, versions: string[] = []) =>
  ({
    id,
    name,
    localized: true,
    rarity: 1,
    category: null,
    inherited: false,
    passive: false,
    factorEligible: true,
    cost: 100,
    versions,
    parents: [],
    conditionGroups: [],
    hintSupports: [],
    eventSupports: [],
  }) as SkillIndexItem;
const skills = [
  skill('1', '직선'),
  skill('2', '코너'),
  skill('3', '질주'),
  skill('4', '외톨이', ['5']),
  skill('5', '외톨이＋', ['4']),
];
const display = (name: string) => ({ name, title: '', label: name, localized: true });
const cardOf = (id: string, name: string, innate: string[]) => ({
  id,
  display: display(name),
  skills: { unique: [], innate, awakening: [], event: [], evolution: [] },
});
const cards = [cardOf('101', '주자', ['1']), cardOf('102', '육성말', ['2'])];
const supports = [{ id: '900', display: display('응원 카드'), hintSkills: ['1'], eventSkills: [] }];

vi.mock('@uma/feature-goal/selectors', () => {
  world.profile = signal(null);
  world.adjustments = signal(null);
  return {
    activeGoalProfile: world.profile,
    goalProfileStatus: signal('none'),
    activeGoalAdjustments: world.adjustments,
  };
});
vi.mock('@uma/feature-deck/selectors', () => {
  world.deck = signal(null);
  world.excluded = signal(null);
  return { deckSelection: world.deck, factorExcluded: world.excluded };
});
vi.mock('../data.ts', () => ({
  loadCatalog: async () =>
    buildFactorCatalog({ skills, details: [], catalog: { items: [], raceNames: ['재팬컵'] } }),
  loadGuides: async () => [],
  data: () => ({
    catalog: async () => ({
      cards,
      supports,
      card: (id: string) => cards.find((c) => c.id === id),
      support: (id: string) => supports.find((s) => s.id === id),
    }),
    load: async (name: string) => {
      if (name === 'skillIndex') return { items: skills };
      if (name === 'scenarioSkills') return { items: [{ skillId: '4', scenarioId: 'aoharu' }] };
      return { items: [] };
    },
  }),
}));

const { createMemoryBackend, createStorage } = await import('@uma/storage');
const { toast } = await import('@uma/ui');
const { default: factors } = await import('../index.ts');
const { default: FactorsPage } = await import('../FactorsPage.tsx');
const { newIndividual, removeIndividual, saveIndividual } = await import('../actions.ts');
const { deps, ensureCatalog, individuals, raisings } = await import('../state.ts');
const { factorIndividuals, factorRaisings } = await import('../selectors.ts');
const { emptyRaising } = await import('./model.ts');

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));
const click = async (name: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  await settle();
};
const seed = (id: string, ...names: string[]) =>
  saveIndividual(
    deps(),
    newIndividual(deps(), {
      id,
      name: id,
      factors: names.map((name, i) => ({
        id: `${id}${i}`,
        name,
        stars: 2,
        reviewed: true,
        sources: [],
      })),
    }),
  );
const open = async (id: string) => {
  render(<FactorsPage subpath={id} query={new URLSearchParams()} {...({} as object)} />);
  await screen.findByRole('textbox', { name: '개체 이름' });
  await settle();
};
/** [인자, 겹침, 얻는 곳]. 첫 칸에는 폰에서만 보이는 줄(겹침, 얻는 곳)도 들어 있어 별까지만 본다 */
const overlapRows = () =>
  within(screen.getByRole('table', { name: '본육성과 겹침' }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => {
      const [name, kind, where] = within(r)
        .getAllByRole('cell')
        .map((c) => c.textContent ?? '');
      return [name!.match(/^.*[★☆]{3}/)![0], kind, where];
    });

beforeAll(async () => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  const storage = createStorage(createMemoryBackend());
  initRuntime({ storage, platform: { kind: 'web' } } as never);
  await startFeatures([factors] as never);
  await ensureCatalog();
});
const resetPrefs = async () => {
  const { showUnneeded: _, ...rest } = await deps().prefs.get();
  await deps().prefs.set(rest);
};
describe('육성마(D347)', () => {
  it('편집기에서 고르고 저장한다. 키운 정보로 알면 비어 있을 때만 그 카드를 보인다', async () => {
    await seed('a', '직선');
    await open('a');
    await click('육성마 고르기');
    await act(async () => void fireEvent.click(screen.getByRole('option', { name: '주자' })));
    expect(screen.getByRole('button', { name: '육성마: 주자' })).toBeTruthy();
    await click('저장');
    expect((await deps().individuals.get('a'))!.cardId).toBe('101');

    await seed('b', '직선');
    await act(() =>
      intents.send('factors.linkRaising', { individualId: 'b', raising: emptyRaising('102') }),
    );
    cleanup();
    await open('b');
    expect(screen.getByRole('button', { name: '육성마: 육성말' })).toBeTruthy();
    await click('육성마: 육성말');
    expect(screen.queryByRole('button', { name: '비우기' })).toBeNull();
  });
});

beforeEach(async () => {
  await resetPrefs();
  for (const i of await deps().individuals.list()) await removeIndividual(deps(), i.id);
  world.profile.value = null;
  world.adjustments.value = null;
  world.excluded.value = null;
  world.deck.value = {
    trainee: '102',
    mainDeck: [null, null, null, null, null, null],
    factorDeck: ['900', null, null, null, null, null],
    eventChoices: [],
  };
  await seed('엄마', '질주');
  await seed('아이', '직선', '코너', '질주', '외톨이', '재팬컵');
  await waitFor(() => expect(individuals.value).toHaveLength(2));
});
afterEach(cleanup);

const inDialog = async (name: string) => {
  const dialog = screen.getByRole('dialog', { name: '키운 정보' });
  await act(async () => void fireEvent.click(within(dialog).getByRole('button', { name })));
  await settle();
};
/** '없는 정보'의 단추들 */
const missing = () =>
  [...(screen.getByText('없는 정보').parentElement?.querySelectorAll('button') ?? [])].map(
    (b) => b.textContent,
  );
const options = () => screen.queryAllByRole('option').filter((o) => o.tagName !== 'OPTION');

/** 주자는 101, 목표에 도움이 되는 스킬은 외톨이(4)뿐 */
const PROFILE = {
  goal: { id: 'g', name: '', pace: '1', runnerCardId: '101', target: { kind: 'custom' } },
  race: { ground: 1, distance: 1600, trackId: null, banned: [] },
  course: { distanceType: 'mile', trackName: null },
  skills: [{ skillId: '4', grade: 'core', suitable: false, judgement: { verdict: 'ok' } }],
  index: { 4: 0 },
  balance: [],
  statProfile: { weights: { speed: 1, stamina: 0, power: 0, guts: 0, wit: 0 } },
};

describe('키운 정보와 출처', () => {
  it('덱에서 불러오고 부모를 골라 저장하면 출처와 겹침이 나오고, 비우면 사라진다', async () => {
    await open('아이');
    expect(screen.queryByRole('group', { name: '출처' })).toBeNull();
    await click('키운 정보 넣기');
    await inDialog('인자작 덱 불러오기');
    await inDialog('부모 1: 고르기');
    // 자기 자신은 부모로 나오지 않는다
    expect(options().map((o) => o.textContent)).toEqual(['엄마']);
    fireEvent.click(options()[0]!);
    await settle();
    // 한 칸에 넣은 개체는 다른 칸에 나오지 않는다
    await inDialog('부모 2: 고르기');
    expect(options()).toHaveLength(0);
    await inDialog('저장');

    await waitFor(() =>
      expect(factorRaisings.byId('아이')).toMatchObject({
        trainee: '102',
        supports: ['900', null, null, null, null, null],
        parents: ['엄마', null],
      }),
    );
    await settle();
    const group = screen.getByRole('group', { name: '출처' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['모든 출처', '편성1', '육성마1', '부모 계승1', '모름1']);
    fireEvent.click(within(group).getByRole('button', { name: /모름/ }));
    await settle();
    expect(screen.queryByRole('button', { name: /^직선/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^외톨이/ })).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: '모든 출처' }));
    await settle();
    // 칩을 누르면 어느 카드인지 글자로 보인다(폰에서는 title을 읽을 수 없다)
    await click(/^직선/);
    expect(screen.getByText(/출처: 응원 카드\(힌트\)/)).toBeTruthy();
    cleanup();

    await open('아이');
    expect(overlapRows()).toEqual([['질주 ★★☆', '겹침', '엄마(계승)']]);
    expect(missing()).toEqual(['목표', '본육성 덱']);

    await click('고치기');
    await inDialog('모두 비우기');
    await inDialog('저장');
    await waitFor(() => expect(factorRaisings.byId('아이')).toBeUndefined());
    await settle();
    expect(screen.queryByRole('group', { name: '출처' })).toBeNull();
  });

  it('본육성 주자·덱·목표와 견준다', async () => {
    world.deck.value = {
      trainee: null,
      mainDeck: ['900', null, null, null, null, null],
      factorDeck: [],
      eventChoices: [],
    };
    world.profile.value = PROFILE;
    // 목표에 도움이 안 되는 직선은 켜야 보인다
    await open('아이');
    expect(overlapRows()).toEqual([['외톨이 ★★☆', '남기기', '']]);
    await act(
      async () =>
        void fireEvent.click(screen.getByRole('switch', { name: '도움이 안 되는 스킬 1개 보기' })),
    );
    await settle();
    expect(overlapRows()).toEqual([
      ['직선 ★★☆', '빼도 됨', '응원 카드(힌트), 주자(초기)'],
      ['외톨이 ★★☆', '남기기', ''],
    ]);
    expect(missing()).toEqual(['부모 개체']);
    // 폰에서는 키운 정보가 맨 아래라 여기서 바로 연다
    await click('부모 개체');
    expect(screen.getByRole('dialog', { name: '키운 정보' })).toBeTruthy();
    cleanup();

    // 덱을 모르면 다른 길이 없다고 할 수 없다
    world.deck.value = { trainee: null, mainDeck: [null], factorDeck: [], eventChoices: [] };
    await open('아이');
    expect(overlapRows()).toEqual([
      ['직선 ★★☆', '빼도 됨', '주자(초기)'],
      ['외톨이 ★★☆', '목표 스킬', ''],
    ]);
    await click('본육성 덱');
    expect(location.hash).toBe('#/deck');
  });

  it('도움이 안 되는 스킬은 기본으로 숨기고, 고른 값을 기억한다. 필수로 정한 스킬은 숨기지 않는다', async () => {
    world.profile.value = PROFILE;
    const toggle = () => screen.queryByRole('switch', { name: /도움이 안 되는 스킬/ });
    await open('아이');
    expect(toggle()?.getAttribute('aria-checked')).toBe('false');
    expect(overlapRows().map((r) => r[0])).toEqual(['외톨이 ★★☆']);
    await act(async () => void fireEvent.click(toggle()!));
    await settle();
    cleanup();
    await open('아이');
    expect(toggle()?.getAttribute('aria-checked')).toBe('true');
    expect(overlapRows()).toHaveLength(2);
    cleanup();

    await resetPrefs();
    world.adjustments.value = {
      goalId: 'g',
      adjustments: { required: ['1'], excluded: [], weights: {} },
    };
    await open('아이');
    expect(overlapRows()).toHaveLength(2);
    expect(toggle()).toBeNull();
  });

  it('줄마다 인자작에서 빼고 다시 넣는다. 되돌릴 수 있고 점수는 그대로다', async () => {
    const off = intents.register('deck', {
      'deck.setFactorExcluded': async ({ goalId, skillId, excluded }) => {
        sent.push([goalId, skillId, excluded]);
        if (fail) throw new Error('x');
        world.excluded.value = { goalId, skillIds: new Set(excluded ? [skillId] : []) };
      },
    });
    const sent: unknown[] = [];
    let fail = false;
    const done = vi.spyOn(toast, 'success');
    const error = vi.spyOn(toast, 'error');
    world.profile.value = PROFILE;
    world.adjustments.value = {
      goalId: 'g',
      adjustments: { required: ['1'], excluded: [], weights: {} },
    };
    await open('아이');
    const before = JSON.stringify(factorIndividuals.scored(PROFILE as never));
    await click('직선 인자작에서 빼기');
    expect(sent).toEqual([['g', '1', true]]);
    // 필수가 아니게 돼도 뺀 스킬은 숨기지 않는다
    world.adjustments.value = null;
    await settle();
    expect(screen.getByRole('button', { name: '직선 인자작에 다시 넣기' })).toBeTruthy();
    expect(JSON.stringify(factorIndividuals.scored(PROFILE as never))).toBe(before);

    // 목표를 바꾼 뒤에 되돌려도 뺄 때의 목표를 되돌린다
    world.profile.value = { ...PROFILE, goal: { ...PROFILE.goal, id: 'h' } };
    await settle();
    expect(screen.queryByRole('button', { name: /직선 인자작/ })).toBeNull();
    await act(async () => done.mock.calls.at(-1)![1]!.action!.onClick());
    expect(sent.at(-1)).toEqual(['g', '1', false]);

    fail = true;
    await click('외톨이 인자작에서 빼기');
    expect(error).toHaveBeenCalledWith('저장하지 못했어요');
    expect(done).toHaveBeenCalledTimes(1);
    off();
  });

  it('같은 계열을 따로 뺐으면 한 번에 다시 넣고, 되돌리면 그때 넣은 것만 다시 뺀다', async () => {
    const sent: unknown[] = [];
    const off = intents.register('deck', {
      'deck.setFactorExcluded': async (p) => void sent.push([p.skillId, p.excluded]),
    });
    const done = vi.spyOn(toast, 'success').mockClear();
    world.profile.value = PROFILE;
    // 5는 외톨이(4)와 같은 계열, 2는 상관없는 스킬
    world.excluded.value = { goalId: 'g', skillIds: new Set(['5', '2']) };
    await open('아이');
    // 이 줄의 스킬을 뺀 것이 아니어도 덱에서는 계열째로 빠진다
    await click('외톨이 인자작에 다시 넣기');
    expect(sent).toEqual([['5', false]]);
    world.excluded.value = { goalId: 'g', skillIds: new Set(['4', '5', '2']) };
    await settle();
    sent.length = 0;
    await click('외톨이 인자작에 다시 넣기');
    expect(sent).toEqual([
      ['4', false],
      ['5', false],
    ]);
    sent.length = 0;
    await act(async () => done.mock.calls.at(-1)![1]!.action!.onClick());
    await settle();
    expect(sent).toEqual([
      ['4', true],
      ['5', true],
    ]);
    off();
  });

  it('목표가 없으면 빼는 단추도 스위치도 없고 모두 보인다', async () => {
    await deps().raisings.put('아이', {
      ...emptyRaising(),
      parents: ['엄마', null],
      updatedAt: '2026-12-23T00:00:00.000Z',
    });
    await waitFor(() => expect(raisings.value?.size).toBe(1));
    await open('아이');
    expect(overlapRows()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /인자작에서 빼기/ })).toBeNull();
    expect(screen.queryByRole('switch', { name: /도움이 안 되는/ })).toBeNull();
  });

  it('부모로 연결한 개체를 지워도 화면이 깨지지 않고 그 칸은 없음이 된다', async () => {
    await deps().raisings.put('아이', {
      ...emptyRaising('102'),
      parents: ['엄마', null],
      updatedAt: '2026-12-23T00:00:00.000Z',
    });
    await removeIndividual(deps(), '엄마');
    await waitFor(() => expect(individuals.value).toHaveLength(1));
    await open('아이');
    expect(missing()).toEqual(['목표', '본육성 덱', '부모 개체']);
    await click('고치기');
    expect(screen.getByRole('button', { name: '부모 1: 고르기' })).toBeTruthy();
  });

  it('덱을 불러와도 육성마만 정해진 덱이면 고른 서포트를 지우지 않고, 예전 기록의 힌트는 지운다', async () => {
    world.deck.value = {
      trainee: '101',
      mainDeck: [],
      factorDeck: [null, null, null, null, null, null],
      eventChoices: [],
    };
    await deps().raisings.put('아이', {
      ...emptyRaising('102'),
      supports: ['900', null, null, null, null, null],
      hintSkillIds: ['4'],
      updatedAt: '2026-12-23T00:00:00.000Z',
    });
    await waitFor(() => expect(raisings.value?.size).toBe(1));
    await open('아이');
    await click('고치기');
    await inDialog('인자작 덱 불러오기');
    await inDialog('저장');
    await waitFor(() =>
      expect(factorRaisings.byId('아이')).toMatchObject({
        trainee: '101',
        supports: ['900', null, null, null, null, null],
        hintSkillIds: [],
        source: 'deck',
      }),
    );
  });

  it('시나리오가 주는 스킬은 그 시나리오로 키웠을 때만 시나리오 출처가 붙는다', async () => {
    const link = (scenario: string) =>
      deps().raisings.put('아이', {
        ...emptyRaising(),
        scenario,
        updatedAt: '2026-12-23T00:00:00.000Z',
      });
    await link('aoharu');
    await waitFor(() => expect(raisings.value?.size).toBe(1));
    await open('아이');
    const group = screen.getByRole('group', { name: '출처' });
    expect(within(group).getByRole('button', { name: /시나리오/ }).textContent).toBe('시나리오1');
    await act(async () => void (await link('climax')));
    await settle();
    expect(within(group).queryByRole('button', { name: /시나리오/ })).toBeNull();
  });

  it('저장 전 개체에는 키운 정보를 넣는 자리가 없다', async () => {
    await open('new');
    expect(screen.queryByText('키운 정보')).toBeNull();
    expect(screen.queryByText('본육성과 겹침')).toBeNull();
  });

  it('키운 정보를 넣어도 점수와 판정, 순위는 같다', async () => {
    const before = JSON.stringify(factorIndividuals.scored(null));
    await deps().raisings.put('아이', {
      ...emptyRaising('102'),
      supports: ['900', null, null, null, null, null],
      parents: ['엄마', null],
      hintSkillIds: ['4'],
      updatedAt: '2026-12-23T00:00:00.000Z',
    });
    await waitFor(() => expect(raisings.value?.size).toBe(1));
    expect(JSON.stringify(factorIndividuals.scored(null))).toBe(before);
  });
});
