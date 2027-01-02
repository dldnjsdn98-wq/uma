import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as DataNs from '@uma/data';
import type * as TrainingDataNs from './data.ts';
import { EMPTY_DECK } from '@uma/domain/training';

/** 던질 경로(읽기 실패). 카드 '30002'는 파일 없음(null) */
const broken = vi.hoisted(() => new Set<string>());
const scenarioEvent = (id: string, scenarioId: string) => ({
  id,
  scenarioId,
  nameKo: `${scenarioId} 이벤트`,
  choices: [],
});
const file = { attribution: { text: '출처' }, items: [], commonEventIds: [] };
vi.mock('@uma/data', async (orig) => ({
  ...(await orig<typeof DataNs>()),
  createDataClient: () => {
    const read = async <T>(name: string, v: T) => {
      if (broken.has(name)) throw new Error(name);
      return v;
    };
    return {
      catalog: () => read('catalog', { card: () => undefined, support: () => undefined }),
      load: (name: string) =>
        read(name, {
          items:
            name === 'scenarios'
              ? ['mujinto', 'uaf'].map((id) => ({ id, nameKo: id, aliases: [] }))
              : [],
        }),
      trainingEvents: (kind: string, id = '') =>
        kind === 'scenario'
          ? read(kind, {
              items: [scenarioEvent('g0-1', 'mujinto'), scenarioEvent('g0-2', 'uaf')],
            })
          : read(kind + id, id === '30002' ? null : { ...file, owner: { kind, id } }),
    };
  },
}));

const deck = {
  ...EMPTY_DECK,
  trainee: '100101',
  supports: ['30001', '30002', null, null, null, null],
};
let D: typeof TrainingDataNs;
beforeEach(async () => {
  broken.clear();
  vi.resetModules();
  D = await import('./data.ts');
});

describe('결과 인자의 이름 사전(D504)', () => {
  it('스킬이 아닌 청·적 인자도 안다. 인자 자료를 못 읽어도 같다', async () => {
    await D.loadBase();
    expect(D.skillNames.value).toEqual(expect.arrayContaining(['근성', '마일']));
    vi.resetModules();
    for (const name of ['factorCatalog', 'factorDetails']) broken.add(name);
    D = await import('./data.ts');
    await D.loadBase();
    expect(D.loadFailed.value.base).toBe(false);
    expect(D.skillNames.value).toEqual(expect.arrayContaining(['근성', '마일']));
  });
});

describe('자료 불러오기 실패(D5)', () => {
  it('다 읽으면 알림 없음. 이벤트 파일이 없는 카드는 실패가 아니다', async () => {
    await D.loadBase();
    await D.loadDeckEvents(deck);
    expect(D.loadFailed.value).toEqual({ base: false, events: false });
  });

  it('도감: 실패를 알리고 다시 시도하면 채워진다', async () => {
    broken.add('skillIndex');
    await D.loadBase();
    expect(D.loadFailed.value.base).toBe(true);
    expect(D.skills.value).toBeNull();
    broken.clear();
    await D.retryLoad();
    expect(D.loadFailed.value.base).toBe(false);
    expect(D.skills.value).not.toBeNull();
  });

  it('시나리오만 못 읽어도 알리고, 나머지는 쓴다', async () => {
    broken.add('scenarios');
    await D.loadBase();
    expect(D.loadFailed.value.base).toBe(true);
    expect(D.skills.value).not.toBeNull();
    broken.clear();
    await D.retryLoad();
    expect(D.loadFailed.value.base).toBe(false);
  });

  it('이벤트: 일부만 못 읽으면 나머지로 만들고 알린다. 다시 시도하면 같은 덱이어도 다시 읽는다', async () => {
    broken.add('support30001');
    await D.loadDeckEvents(deck);
    expect(D.loadFailed.value.events).toBe(true);
    const partial = D.deckEvents.value;
    expect(partial).not.toBeNull();
    broken.clear();
    await D.retryLoad();
    expect(D.loadFailed.value.events).toBe(false);
    expect(D.deckEvents.value).not.toBe(partial);
  });
});

describe('시나리오 이벤트(T28)', () => {
  const ids = () => D.deckEvents.value!.index.all.map((e) => e.event.id);
  it('지금 시나리오의 것만 넣고, 시나리오를 모르면 모두 넣는다. 시나리오가 바뀌면 다시 만든다', async () => {
    await D.loadBase();
    await D.loadDeckEvents(deck);
    expect(ids()).toEqual(['g0-1', 'g0-2']);
    await D.loadDeckEvents({ ...deck, scenario: 'mujinto' });
    expect(ids()).toEqual(['g0-1']);
    await D.loadDeckEvents({ ...deck, scenario: 'uaf' });
    expect(ids()).toEqual(['g0-2']);
  });
});
