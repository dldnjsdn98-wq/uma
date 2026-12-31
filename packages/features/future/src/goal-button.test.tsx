// @vitest-environment jsdom
/** [목표로 정하기]가 실패할 때(D464): 말없이 끝나지 않고, 대회 목록 없이도 코스로 찾는다 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { Competition, CoursesIndex } from '@uma/schema/data';
import { intents } from '@uma/runtime';
import { toast } from '@uma/ui';
import type { EventRow } from './event-rows.ts';

const load = vi.hoisted(() => ({ courses: vi.fn(), competitions: vi.fn() }));
vi.mock('./data.ts', async (original) => ({
  ...(await original<object>()),
  loadCoursesIndex: load.courses,
  loadCompetitions: load.competitions,
}));
vi.mock('./Opinions.tsx', () => ({ Opinions: () => null, eventOpinionTarget: () => null }));
const { EventDrawer } = await import('./EventDrawer.tsx');

const courses = {
  tracks: [{ trackId: '10008', name: '교토', nameJa: null }],
  items: [{ courseKey: '10807', trackId: '10008', length: 2000, terrain: 1 }],
} as unknown as CoursesIndex;
const cm40 = {
  id: 'cm40',
  kind: 'cm',
  dates: { krDate: null, krEstimated: '2027-01-11', jpDate: null },
} as Competition;
const row = {
  e: {
    id: 'x',
    kind: 'champions-meeting',
    name: '챔피언스 미팅 CLASSIC',
    nameJa: null,
    dates: cm40.dates,
    durationDays: 6,
    summary: null,
    course: { trackName: '교토', distance: 2000, ground: 'turf' },
    incomeIds: [],
    sources: [],
  },
  date: '2027-01-11',
  end: '2027-01-17',
  estimated: true,
  overlap: false,
  reward: null,
  rankBased: false,
  freePulls: null,
} as EventRow;

describe('목표로 정하기', () => {
  const setActive = vi.fn();
  let off: () => void;
  const press = () => {
    render(<EventDrawer row={row} today="2026-12-30" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '목표로 정하기' }));
  };
  const toasts = () => ({ error: vi.spyOn(toast, 'error'), success: vi.spyOn(toast, 'success') });
  const failure = '목표로 정하지 못했어요. 다시 시도해 주세요';

  beforeEach(() => {
    load.courses.mockResolvedValue(courses);
    load.competitions.mockResolvedValue([cm40]);
    setActive.mockReset();
    off = intents.register('goal', { 'goal.setActive': setActive } as never);
  });
  afterEach(() => {
    off();
    cleanup();
    vi.restoreAllMocks();
  });

  it('대회 목록만 못 읽었으면 경기장과 거리로 찾는다', async () => {
    load.competitions.mockRejectedValue(new Error('offline'));
    const t = toasts();
    press();
    await vi.waitFor(() =>
      expect(t.success).toHaveBeenCalledWith('목표로 정했어요. 날씨와 계절은 목표에서 골라 주세요'),
    );
    expect(setActive.mock.calls[0]![0]).toMatchObject({
      race: { kind: 'race', courseKey: '10807' },
    });
    expect(t.error).not.toHaveBeenCalled();
  });

  it('정하는 동안에는 다시 누를 수 없다', async () => {
    let release!: (c: Competition[]) => void;
    load.competitions.mockReturnValue(new Promise((r) => (release = r)));
    const t = toasts();
    press();
    const button = () => screen.getByRole('button', { name: '목표로 정하기' });
    await vi.waitFor(() => expect(button()).toHaveProperty('disabled', true));
    fireEvent.click(button());
    release([cm40]);
    await vi.waitFor(() => expect(t.success).toHaveBeenCalledWith('목표로 정했어요'));
    await vi.waitFor(() => expect(button()).toHaveProperty('disabled', false));
    expect(setActive).toHaveBeenCalledTimes(1);
  });

  it('대회 목록에 있으면 코스를 못 읽어도 그 대회로 정한다', async () => {
    load.courses.mockRejectedValue(new Error('offline'));
    const t = toasts();
    press();
    await vi.waitFor(() => expect(t.success).toHaveBeenCalled());
    expect(setActive.mock.calls[0]![0]).toMatchObject({
      race: { kind: 'competition', competitionId: 'cm40' },
    });
  });

  it('코스를 못 읽고 대회 목록에도 없으면 실패를 알리고 목표를 만들지 않는다', async () => {
    load.courses.mockRejectedValue(new Error('offline'));
    load.competitions.mockResolvedValue([]);
    const t = toasts();
    press();
    await vi.waitFor(() => expect(t.error).toHaveBeenCalledWith(failure));
    expect(setActive).not.toHaveBeenCalled();
    expect(t.success).not.toHaveBeenCalled();
  });

  it('목표 기능이 저장하지 못하면 실패를 알린다', async () => {
    setActive.mockRejectedValue(new Error('저장 공간 부족'));
    const t = toasts();
    press();
    await vi.waitFor(() => expect(t.error).toHaveBeenCalledWith(failure));
    expect(t.success).not.toHaveBeenCalled();
  });
});
