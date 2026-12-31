// @vitest-environment jsdom
/** 화면 동작 고정: 불러오기 실패와 재시도, 목록·상세, 직접 입력, 인자 도감 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import type * as conditions from '@uma/domain/conditions';
import { buildSkillIndex } from '@uma/domain/skills';
import { initRuntime, persisted, startFeatures } from '@uma/runtime';
import type { Competition, FactorDetail, SkillDetail, SkillIndexItem } from '@uma/schema/data';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import * as data from './data.ts';
import skills from './index.ts';
import SkillsPage from './SkillsPage.tsx';
import { prefsStore } from './store.ts';

const judged = vi.hoisted(() => ({ count: 0 }));
vi.mock('@uma/domain/conditions', async (original) => {
  const real = await original<typeof conditions>();
  return {
    ...real,
    judgeWithContext: (...args: Parameters<typeof real.judgeWithContext>) => {
      judged.count++;
      return real.judgeWithContext(...args);
    },
  };
});
vi.mock('./data.ts', () => ({
  loadSkillsData: vi.fn(),
  loadDetails: vi.fn(),
  loadCatalog: vi.fn(),
  loadFactors: vi.fn(),
  loadMargins: vi.fn(),
}));
const load = vi.mocked(data);

const file = <T,>(items: T[]) => ({
  schemaVersion: 1 as const,
  meta: {
    sources: [{ name: '자료 출처', url: 'https://example.com/skills', checkedAt: '2026-12-01' }],
  },
  items,
});
const group = { precondition: '', condition: 'rotation==1' };
const item = (id: string, name: string, over: Partial<SkillIndexItem> = {}): SkillIndexItem => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: null,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [group],
  hintSupports: [],
  eventSupports: [],
  ...over,
});
const detail = (id: string): SkillDetail => ({
  id,
  nameJa: null,
  description: `설명 ${id}`,
  groups: [
    {
      ...group,
      baseTime: 24000,
      cooldown: 300000,
      effects: [{ type: 27, value: 1500, target: null }],
    },
  ],
});
const factor = (id: string, name: string, over: Partial<FactorDetail> = {}): FactorDetail => ({
  id,
  name,
  nameJa: null,
  category: '스킬인자' as FactorDetail['category'],
  kind: 'skill',
  localized: true,
  verified: true,
  hintSkillIds: ['1'],
  rawType: null,
  effectKind: null,
  aptitude: null,
  stat: null,
  skillId: null,
  hintSkillName: null,
  unconditional: false,
  conditionHint: null,
  note: null,
  evidence: '',
  rawEffects: [{ type: 41, value1: [1], value2: [1, 3] }],
  ...over,
});
const competition = {
  id: 'cm1',
  kind: 'cm',
  name: '테스트 대회',
  status: 'confirmed',
  dates: { krDate: '2026-01-01', krEstimated: null, jpDate: null },
  endKr: '2026-01-07',
  courseKey: '10906',
  trackId: '10009',
  trackName: '한신',
  distance: 2200,
  ground: 1,
  turn: 1,
  season: 2,
  weather: 1,
  condition: 1,
  banned: [],
  banPolicy: null,
  recommendedByStyle: {},
  note: null,
  guideNote: null,
  source: null,
  guideUrl: null,
} as Competition;

const index = buildSkillIndex(
  file([
    item('1', '우회전 스킬', { hintSupports: ['30001'], parents: ['2'] }),
    item('2', '좌회전 스킬', {
      rarity: 2,
      conditionGroups: [{ precondition: '', condition: 'rotation==2' }],
      versions: ['1'],
    }),
    item('3', '원어 스킬', { localized: false }),
  ]),
  file(['1', '2', '3'].map(detail)),
);

const prefs = persisted(prefsStore);
const props = { subpath: '', params: {}, query: {} } as unknown as Parameters<typeof SkillsPage>[0];
let stop = () => {};
beforeAll(async () => {
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', has: () => false } as unknown as Parameters<
      typeof initRuntime
    >[0]['platform'],
  });
  ({ stop } = await startFeatures([skills]));
  await prefs.reload();
});
afterAll(() => stop());
beforeEach(async () => {
  await prefs.update(() => prefsStore.defaults());
  load.loadSkillsData.mockResolvedValue({ index, competitions: [competition] });
  load.loadDetails.mockResolvedValue(file(['1', '2', '3'].map(detail)));
  load.loadCatalog.mockRejectedValue(new Error('catalog'));
  load.loadMargins.mockRejectedValue(new Error('margins'));
  load.loadFactors.mockResolvedValue(
    file([
      factor('10', '우회전 인자', { conditionHint: '획득 조건', note: '메모 글' }),
      factor('11', '원어 인자', { localized: false, verified: false, hintSkillIds: [] }),
    ]),
  );
});
afterEach(cleanup);

describe('스킬 목록', () => {
  it('실패하면 다시 시도로 다시 읽는다', async () => {
    load.loadSkillsData.mockRejectedValueOnce(new Error('offline'));
    render(<SkillsPage {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('우회전 스킬')).toBeTruthy();
    expect(screen.getByTestId('skill-count').textContent).toBe('2개');
  });

  it('북마크·필수를 누르면 저장하고 상세는 열지 않는다', async () => {
    render(<SkillsPage {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: '우회전 스킬 북마크' }));
    fireEvent.click(screen.getAllByRole('checkbox', { name: '우회전 스킬 필수' })[0]!);
    await waitFor(() =>
      expect(prefs.value.value.base).toEqual({ bookmarks: ['1'], required: ['1'] }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('필터는 화면을 다시 열어도 남고, 지우기로 처음으로 돌아간다', async () => {
    const first = render(<SkillsPage {...props} />);
    const box = await screen.findByRole('searchbox', { name: '스킬 검색' });
    fireEvent.input(box, { target: { value: '없는 이름' } });
    await screen.findByText('조건에 맞는 스킬이 없어요');
    first.unmount();
    render(<SkillsPage {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: '필터 지우기' }));
    expect(await screen.findByText('좌회전 스킬')).toBeTruthy();
  });

  it('상세: 일부 자료가 없어도 열리고, 같은 계열로 옮겨 간다', async () => {
    render(<SkillsPage {...props} />);
    fireEvent.click(await screen.findByText('우회전 스킬'));
    const drawer = await screen.findByRole('dialog');
    await within(drawer).findByText('설명 1');
    const titles = [...drawer.querySelectorAll('h3')].map((h) => h.textContent);
    expect(titles).toEqual(['같은 계열', '효과', '얻는 서포트', '인자', '출처']);
    // 카탈로그를 못 읽으면 서포트 id를 그대로 보인다
    expect(within(drawer).getByText('30001')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: '좌회전 스킬' }));
    await within(await screen.findByRole('dialog')).findByText('설명 2');
  });
});

describe('스킬 목록: 찾은 문제(D13)', () => {
  it('북마크이면서 필수인 스킬은 칩에서 한 번만 센다', async () => {
    await prefs.update((p) => ({ ...p, base: { bookmarks: ['1', '2'], required: ['1'] } }));
    render(<SkillsPage {...props} />);
    const chip = await screen.findByRole('button', { name: /^북마크, 필수/ });
    expect(chip.textContent).toBe('북마크, 필수2');
    fireEvent.click(chip);
    await waitFor(() => expect(screen.getByTestId('skill-count').textContent).toBe('2개'));
    // 필터는 화면을 다시 열어도 남으므로 되돌린다
    fireEvent.click(chip);
  });

  it('각질을 저장하지 못하면 저장 실패로 알린다', async () => {
    const error = vi.spyOn(toast, 'error').mockImplementation(() => undefined as never);
    render(<SkillsPage {...props} />);
    await openRace();
    const pace = await screen.findByRole('radio', { name: '추입' });
    vi.spyOn(prefs, 'update').mockRejectedValueOnce(new Error('quota'));
    fireEvent.click(pace);
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith('저장하지 못했어요. 다시 시도해 주세요'),
    );
  });

  it('다른 스킬을 열 때 이전 스킬의 내용을 그리지 않는다', async () => {
    render(<SkillsPage {...props} />);
    fireEvent.click(await screen.findByText('우회전 스킬'));
    await screen.findByText('설명 1');
    const seen: string[] = [];
    const observer = new MutationObserver(() => {
      const dialog = document.querySelector('[role=dialog]');
      if (dialog?.textContent?.includes('#2')) seen.push(dialog.textContent);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    // act로 감싸면 효과까지 한 번에 돌아 중간 그림을 볼 수 없으니 바로 누른다
    within(screen.getByRole('dialog')).getByRole('button', { name: '좌회전 스킬' }).click();
    await screen.findByText('설명 2');
    observer.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((t) => t.includes('설명 1'))).toEqual([]);
  });
});

describe('터치로 읽는 설명(D63)', () => {
  it('판정 이유를 상세에 글자로 적는다', async () => {
    render(<SkillsPage {...props} />);
    fireEvent.click(await screen.findByText('좌회전 스킬'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('판정 이유').nextElementSibling?.textContent).toBe(
      '이 대회나 각질에서는 발동하지 않아요',
    );
  });

  it('금지 스킬 이름은 단추를 눌러 펴고, 대회 메모는 글자로 읽는다', async () => {
    load.loadSkillsData.mockResolvedValue({
      index,
      competitions: [{ ...competition, banned: ['가 스킬', '나 스킬'], note: '대회 메모' }],
    });
    render(<SkillsPage {...props} />);
    const help = await screen.findByRole('button', { name: '금지 스킬 2종' });
    const names = screen.getByText('가 스킬, 나 스킬');
    expect(names.hidden).toBe(true);
    fireEvent.click(help);
    await waitFor(() => expect(names.hidden).toBe(false));
    fireEvent.click(help);
    await waitFor(() => expect(names.hidden).toBe(true));
    // 목표가 없으면 메모는 대회를 고르는 자리 안에 있다
    expect(screen.queryByText('대회 메모')).toBeNull();
    await openRace();
    expect(await screen.findByText('대회 메모')).toBeTruthy();
  });
});

describe('누른 줄의 자리(D475)', () => {
  const abc = buildSkillIndex(
    file(['가 스킬', '나 스킬', '다 스킬'].map((n, i) => item(`${i + 1}`, n))),
    file([]),
  );
  const names = () =>
    [...document.querySelectorAll('[data-row] .skills-name')].map((e) => e.textContent);
  const starAt = (i: number) =>
    document.querySelectorAll('[data-row]')[i]!.querySelector<HTMLElement>('button')!;
  const requiredAt = (i: number) =>
    document.querySelectorAll('[data-row]')[i]!.querySelector<HTMLElement>('input')!;
  beforeEach(() => {
    load.loadSkillsData.mockResolvedValue({ index: abc, competitions: [competition] });
  });

  it.each([
    ['별', starAt, 'bookmarks'],
    ['필수', requiredAt, 'required'],
  ] as const)('%s: 같은 자리를 두 번 누르면 원래대로 돌아온다', async (_, at, key) => {
    render(<SkillsPage {...props} />);
    await screen.findByText('다 스킬');
    fireEvent.click(at(2));
    await waitFor(() => expect(prefs.value.value.base[key]).toEqual(['3']));
    await act(async () => {});
    expect(names()).toEqual(['가 스킬', '나 스킬', '다 스킬']);
    fireEvent.click(at(2));
    await waitFor(() => expect(prefs.value.value.base[key]).toEqual([]));
    expect(names()).toEqual(['가 스킬', '나 스킬', '다 스킬']);
  });

  it('검색을 바꾸거나 화면을 다시 열면 새 순서로 정렬한다', async () => {
    const first = render(<SkillsPage {...props} />);
    await screen.findByText('다 스킬');
    fireEvent.click(starAt(2));
    await waitFor(() => expect(prefs.value.value.base.bookmarks).toEqual(['3']));
    const box = screen.getByRole('searchbox', { name: '스킬 검색' });
    fireEvent.input(box, { target: { value: '스킬' } });
    await waitFor(() => expect(names()).toEqual(['다 스킬', '가 스킬', '나 스킬']));
    fireEvent.click(starAt(2));
    await waitFor(() => expect(prefs.value.value.base.bookmarks).toEqual(['3', '2']));
    expect(names()).toEqual(['다 스킬', '가 스킬', '나 스킬']);
    fireEvent.input(box, { target: { value: '' } });
    await waitFor(() => expect(names()).toEqual(['나 스킬', '다 스킬', '가 스킬']));
    fireEvent.click(starAt(0));
    await waitFor(() => expect(prefs.value.value.base.bookmarks).toEqual(['3']));
    first.unmount();
    render(<SkillsPage {...props} />);
    await screen.findByText('다 스킬');
    expect(names()).toEqual(['다 스킬', '가 스킬', '나 스킬']);
  });

  it('북마크, 필수만 볼 때 별을 꺼도 줄이 남고, 필터를 다시 켜면 빠진다', async () => {
    await prefs.update((p) => ({ ...p, base: { bookmarks: ['1', '2'], required: [] } }));
    render(<SkillsPage {...props} />);
    const chip = await screen.findByRole('button', { name: /^북마크, 필수/ });
    fireEvent.click(chip);
    await waitFor(() => expect(names()).toEqual(['가 스킬', '나 스킬']));
    fireEvent.click(starAt(0));
    await waitFor(() => expect(chip.textContent).toBe('북마크, 필수1'));
    expect(names()).toEqual(['가 스킬', '나 스킬']);
    expect(starAt(0).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip);
    fireEvent.click(chip);
    await waitFor(() => expect(names()).toEqual(['나 스킬']));
    fireEvent.click(chip);
  });
});

describe('판정을 다시 하지 않는 때(D263)', () => {
  it('북마크나 필수를 누르면 표시만 바뀐다', async () => {
    render(<SkillsPage {...props} />);
    const star = await screen.findByRole('button', { name: '우회전 스킬 북마크' });
    judged.count = 0;
    fireEvent.click(star);
    await waitFor(() => expect(star.getAttribute('aria-pressed')).toBe('true'));
    fireEvent.click(screen.getAllByRole('checkbox', { name: '우회전 스킬 필수' })[0]!);
    await waitFor(() => expect(prefs.value.value.base.required).toEqual(['1']));
    // 저장이 끝나면 저장소를 다시 읽어 설정이 새 객체로 온다. 그 뒤까지 기다린다
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(judged.count).toBe(0);
    // 대회 조건이 바뀌면 다시 판정한다
    await openRace();
    fireEvent.click(screen.getByRole('radio', { name: '추입' }));
    await waitFor(() => expect(judged.count).toBeGreaterThan(0));
  });
});

/** 접어 둔 대회와 각질을 편다(목표가 없을 때) */
async function openRace() {
  const row = (await screen.findByTestId('race-summary')).closest('.skills-race');
  fireEvent.click(row!.querySelector('button')!);
  await screen.findByRole('combobox', { name: '대회' });
}

describe('대회와 각질 접기(T30)', () => {
  it('접힌 줄에 고른 대회와 각질이 보이고, 펴서 바꾸면 줄도 바뀐다', async () => {
    render(<SkillsPage {...props} />);
    const row = await screen.findByRole('button', { name: '자동: 테스트 대회 선행' });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('radio', { name: '추입' })).toBeNull();
    fireEvent.click(row);
    fireEvent.click(await screen.findByRole('radio', { name: '추입' }));
    fireEvent.change(screen.getByRole('combobox', { name: '대회' }), {
      target: { value: competition.id },
    });
    expect(await screen.findByRole('button', { name: '테스트 대회 (2026-01-01) 추입' })).toBe(row);
  });

  it('직접 입력한 조건을 쓰면 접힌 줄에 직접 입력이라고 보인다', async () => {
    await prefs.update((p) => ({ ...p, useCustom: true }));
    render(<SkillsPage {...props} />);
    expect(await screen.findByRole('button', { name: '직접 입력 선행' })).toBeTruthy();
  });
});

describe('직접 입력 대회', () => {
  it('거리를 한 글자씩 쳐도 친 값이 저장된다(D12)', async () => {
    await prefs.update((p) => ({ ...p, useCustom: true }));
    render(<SkillsPage {...props} />);
    await openRace();
    const distance = (await screen.findByLabelText('거리(m)')) as HTMLInputElement;
    // 모두 선택하고 1800을 친다: 칸에 있는 글자 뒤에 한 글자씩 붙는다
    distance.value = '';
    for (const key of '1800') {
      fireEvent.input(distance, { target: { value: distance.value + key } });
      await act(async () => {});
    }
    fireEvent.focusOut(distance);
    await waitFor(() => expect(prefs.value.value.custom.distance).toBe(1800));
    expect(distance.value).toBe('1800');
  });

  it('경기장 ID를 비우면 미확인(0)이 된다', async () => {
    const custom = { ...prefsStore.defaults().custom, trackId: 10009 };
    await prefs.update((p) => ({ ...p, useCustom: true, custom }));
    render(<SkillsPage {...props} />);
    await openRace();
    const track = await screen.findByLabelText('경기장 ID');
    fireEvent.input(track, { target: { value: '' } });
    fireEvent.focusOut(track);
    await waitFor(() => expect(prefs.value.value.custom.trackId).toBe(0));
  });

  it('값은 칸을 벗어날 때 범위로 자르고, 금지 목록도 그때 저장한다', async () => {
    await prefs.update((p) => ({ ...p, useCustom: true }));
    render(<SkillsPage {...props} />);
    await openRace();
    const distance = await screen.findByLabelText('거리(m)');
    fireEvent.input(distance, { target: { value: '9000' } });
    fireEvent.focusOut(distance);
    await waitFor(() => expect(prefs.value.value.custom.distance).toBe(4000));
    fireEvent.change(screen.getByLabelText('회전'), { target: { value: '2' } });
    await waitFor(() => expect(prefs.value.value.custom.turn).toBe(2));
    expect(screen.getByTestId('race-summary').textContent).toBe('직접 입력, 잔디 4000m, 좌회전');

    const banned = screen.getByLabelText('금지 스킬(줄마다 이름)');
    fireEvent.input(banned, { target: { value: ' 가 \n\n나' } });
    expect(prefs.value.value.custom.banned).toEqual([]);
    fireEvent.focusOut(banned);
    await waitFor(() => expect(prefs.value.value.custom.banned).toEqual(['가', '나']));
  });
});

describe('인자 도감', () => {
  const factors = { ...props, subpath: 'factors' };

  it('연결 스킬 이름으로 찾고 상세를 연다', async () => {
    render(<SkillsPage {...factors} />);
    expect(await screen.findByText('우회전 인자')).toBeTruthy();
    expect(screen.queryByText('원어 인자')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '한국어 미확인 포함' }));
    expect(await screen.findByText('원어 인자')).toBeTruthy();
    fireEvent.input(screen.getByRole('searchbox', { name: '인자 검색' }), {
      target: { value: '우회전 스킬' },
    });
    await waitFor(() => expect(screen.queryByText('원어 인자')).toBeNull());
    fireEvent.click(screen.getByText('우회전 인자'));
    const drawer = await screen.findByRole('dialog');
    const titles = [...drawer.querySelectorAll('h3')].map((h) => h.textContent);
    expect(titles).toEqual(['효과', '힌트 스킬', '획득 참고', '메모']);
    expect(drawer.textContent).toContain('우회전 스킬 힌트 Lv 1, 3');
  });

  it('실패하면 다시 시도로 다시 읽는다', async () => {
    load.loadFactors.mockRejectedValueOnce(new Error('offline'));
    render(<SkillsPage {...factors} />);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('우회전 인자')).toBeTruthy();
  });
});
