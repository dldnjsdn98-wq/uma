import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Signal } from '@preact/signals';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ownership } from '@uma/feature-collection/selectors';
import { initRuntime, todayKst } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { loadDeckData, type DeckData } from './data.ts';
import { ctxOf, profile } from './fixture.test-util.ts';
import { computeDesign } from './model.ts';
import { DEFAULT_DECK_STATE, setSlot } from './store.ts';

/** 실제 데이터 + 실제 보유 selector: 아직 안 나온 R·SR이 내 카드로 덱에 들어가지 않는다 */
const SR = '20090'; // 한국 출시 2026-12-29
const today = todayKst as Signal<string>;
const real = today.value;
let data: DeckData;

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return new Response(await readFile(path.resolve('packages/data/generated', rel), 'utf8'));
  });
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false } as never,
  });
  data = await loadDeckData();
  // R은 카탈로그를 읽은 뒤에야 보유로 나온다
  await vi.waitFor(() => expect(ownership.hasSupport('10001')).toBe(true));
}, 30_000);
afterAll(() => {
  today.value = real;
  vi.unstubAllGlobals();
});

/** SR이 주는 스킬만 목표로 두고, 미출시와 R·SR을 모두 후보에 넣은 추천 덱 */
function design(day: string, locked = DEFAULT_DECK_STATE.locked) {
  today.value = day;
  const card = data.catalog.support(SR)!;
  const skills = [...card.hintSkills, ...card.eventSkills];
  const [sample] = profile.skills;
  return computeDesign({
    ...ctxOf({ ...DEFAULT_DECK_STATE, includeLowerRarity: true, locked }),
    data: { ...data, guides: [] },
    profile: {
      ...profile,
      skills: skills.map((skillId) => ({ ...sample!, skillId })),
      index: Object.fromEntries(skills.map((id, i) => [id, i])),
    },
    ownership,
    includeUpcoming: true,
    today: day,
  });
}
const rowOf = (d: ReturnType<typeof design>) => d.slots.find((s) => s?.cardId === SR);

describe('안 나온 R·SR과 추천 덱', () => {
  it('내 카드 칸에는 나온 카드만 들어간다', () => {
    const d = design('2026-12-24', setSlot(DEFAULT_DECK_STATE.locked, 0, SR));
    // 고정해도 내 카드가 아니라 대여로만 들어간다
    expect(rowOf(d)?.rental).toBe(true);
    const mine = design('2026-12-24').slots.filter((s) => s && !s.rental);
    expect(mine.length).toBeGreaterThan(0);
    for (const s of mine) expect(ownership.hasSupport(s!.cardId)).toBe(true);
    expect(mine.map((s) => s!.cardId)).not.toContain(SR);
  });

  it('나온 뒤에는 내 카드로 들어간다', () => {
    const d = design('2027-01-05', setSlot(DEFAULT_DECK_STATE.locked, 0, SR));
    expect(rowOf(d)?.rental).toBe(false);
  });
});
