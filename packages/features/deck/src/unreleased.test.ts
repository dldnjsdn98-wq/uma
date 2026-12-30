import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Signal } from '@preact/signals';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { listedSupports, ownership } from '@uma/feature-collection/selectors';
import { calibrateDates, makeKrCalibration, type KrCalibration } from '@uma/domain/kr-release';
import { initRuntime, todayKst } from '@uma/runtime';
import type { KrJpOffsetModel, ServerDates } from '@uma/schema/data';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { loadDeckData, type DeckData } from './data.ts';
import { ctxOf, profile } from './fixture.test-util.ts';
import { computeDesign } from './model.ts';
import { DEFAULT_DECK_STATE, setSlot } from './store.ts';

/** 사용자의 한국 일정 보정(DOM-08) */
let calibration: KrCalibration | null = null;
vi.mock('@uma/feature-shell/selectors', async (original) => ({
  ...(await original<object>()),
  krDates: (dates: ServerDates) => calibrateDates(dates, calibration),
}));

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
function design(
  day: string,
  locked = DEFAULT_DECK_STATE.locked,
  { id = SR, includeUpcoming = true, owned = false } = {},
) {
  today.value = day;
  const card = data.catalog.support(id)!;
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
    ownership: owned
      ? { ...ownership, supportLB: (x: string) => (x === id ? 4 : ownership.supportLB(x)) }
      : ownership,
    includeUpcoming,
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

describe('한국 미출시로 확인한 SSR(정글 포켓, D404)', () => {
  const id = '30240';
  const has = (o: { includeUpcoming: boolean; owned?: boolean }) =>
    design('2026-12-30', undefined, { id, ...o }).candidates.some((c) => c.id === id);

  it("'미출시 포함'을 끄면 대여로도 추천하지 않고, 켜거나 보유로 등록하면 후보다", () => {
    expect(has({ includeUpcoming: false })).toBe(false);
    expect(has({ includeUpcoming: true })).toBe(true);
    expect(has({ includeUpcoming: false, owned: true })).toBe(true);
  });
  it("보유 목록에도 '미출시 포함'을 켤 때만 나온다", () => {
    const listed = (includeUpcoming: boolean) =>
      listedSupports(data.catalog, { includeUpcoming, today: '2026-12-30' }).some(
        (s) => s.id === id,
      );
    expect([listed(false), listed(true)]).toEqual([false, true]);
  });
  it('한국 일정 보정이 있어도 다시 나타나지 않는다', async () => {
    const file = path.resolve('packages/data/generated/kr-jp-offset.json');
    const model = JSON.parse(await readFile(file, 'utf8')) as KrJpOffsetModel;
    calibration = makeKrCalibration(model, [{ jpDate: '2025-02-14', krDate: '2026-06-10' }]);
    try {
      expect(calibration.pairs).toHaveLength(1);
      expect(has({ includeUpcoming: false })).toBe(false);
      const shown = listedSupports(data.catalog, { includeUpcoming: false, today: '2026-12-30' });
      expect(shown.map((s) => s.id)).not.toContain(id);
    } finally {
      calibration = null;
    }
  });
});
