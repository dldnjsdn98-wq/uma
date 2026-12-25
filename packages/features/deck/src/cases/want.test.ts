/** intent deck.wantSkills(RUN-03): 챙길 스킬에 더하고 카드 찾기를 펼친다 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { initRuntime, intents, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { data } from '../fixture.test-util.ts';

const loadDeckData = vi.hoisted(() => vi.fn());
const navigate = vi.hoisted(() => vi.fn());
vi.mock('../data.ts', () => ({ loadDeckData }));
vi.mock('@uma/runtime', async (original) => ({ ...(await original<object>()), navigate }));

import { deckState } from '../actions.ts';
import deck from '../index.ts';
import { DEFAULT_DECK_STATE, setSlot } from '../store.ts';
import { deckTab, openCases } from '../view.ts';

/** 9001~9070은 흰 인자 대상, 8001은 금색(서포트 이벤트만), 8002는 서포트도 인자도 없음, 8003은 한국어 미확인 */
const base = data.index.all[0]!;
const skill = (id: string, over: Partial<typeof base> = {}) => ({
  ...base,
  id,
  name: id,
  localized: true,
  factorEligible: true,
  hintSupports: [],
  eventSupports: [],
  ...over,
});
const many = Array.from({ length: 70 }, (_, i) => String(9001 + i));
const skills = new Map(
  [
    ...many.map((id) => skill(id)),
    skill('8001', { factorEligible: false, eventSupports: ['30001'] }),
    skill('8002', { factorEligible: false }),
    skill('8003', { localized: false }),
  ].map((s) => [s.id, s]),
);

let stop = () => {};
beforeAll(async () => {
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false } as never,
  });
  ({ stop } = await startFeatures([deck]));
});
afterAll(() => stop());
beforeEach(async () => {
  vi.restoreAllMocks();
  navigate.mockReset();
  loadDeckData
    .mockReset()
    .mockResolvedValue({ ...data, index: { ...data.index, byId: (id: string) => skills.get(id) } });
  deckTab.value = 'main';
  openCases.value = false;
  await deckState.set(structuredClone(DEFAULT_DECK_STATE));
});
const want = (...skillIds: string[]) => intents.send('deck.wantSkills', { skillIds });

describe('intent deck.wantSkills', () => {
  it('이미 담은 것과 중복을 빼고 뒤에 더하며, 다른 설정은 그대로 두고 카드 찾기를 펼친다', async () => {
    const before = {
      ...DEFAULT_DECK_STATE,
      trainee: '100101',
      locked: setSlot(DEFAULT_DECK_STATE.locked, 0, '30001'),
      mainDeck: setSlot(DEFAULT_DECK_STATE.mainDeck, 5, '30002'),
      required: ['9002'],
      eventChoices: [{ cardId: '30001', eventId: 'e', choiceIndex: 0, skillIds: ['9002'] }],
    };
    await deckState.set(before);
    expect(await want('9001', '9002', '9001', '8001')).toEqual({ added: 2, unknown: [] });
    expect(deckState.value.value).toEqual({ ...before, required: ['9002', '9001', '8001'] });
    expect(navigate).toHaveBeenCalledWith('/deck');
    expect(deckTab.value).toBe('factor');
    expect(openCases.value).toBe(true);
  });

  it('데이터에 없거나 인자·카드로 얻을 수 없는 스킬은 담지 않고 돌려준다', async () => {
    expect(await want('9001', '없음', '8002', '8003')).toEqual({
      added: 1,
      unknown: ['없음', '8002', '8003'],
    });
    expect(deckState.value.value.required).toEqual(['9001']);
  });

  it('60개를 넘으면 앞에서부터 담고, 못 담은 수를 알린다', async () => {
    const show = vi.spyOn(toast, 'show');
    await deckState.set({ ...DEFAULT_DECK_STATE, required: many.slice(0, 58) });
    expect(await want(...many.slice(57, 63))).toEqual({ added: 2, unknown: [] });
    expect(deckState.value.value.required).toEqual(many.slice(0, 60));
    expect(show.mock.calls[0]![0]).toBe('스킬은 60개까지라 3개는 담지 못했어요');
    // 이미 가득이면 하나도 담지 않는다
    expect(await want('9070')).toEqual({ added: 0, unknown: [] });
    expect(deckState.value.value.required).toHaveLength(60);
  });

  it('데이터를 못 읽으면 아무것도 바꾸지 않고 오류를 낸다', async () => {
    loadDeckData.mockRejectedValue(new Error('끊김'));
    await expect(want('9001')).rejects.toThrow();
    expect(deckState.value.value.required).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
    expect(openCases.value).toBe(false);
  });
});
