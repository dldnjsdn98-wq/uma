// @vitest-environment jsdom
/** 유튜버 의견: 픽업·일정 드로어에 보이고, 기한이 지나거나 자료가 없으면 보이지 않는다 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type { FutureEventsFile, FutureOpinion, FutureOpinionsFile } from '@uma/schema/data';
import { initRuntime, intents, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import future from './index.ts';
import FuturePage from './FuturePage.tsx';
import { futureData } from './data.ts';
import { goalTargetFor } from './model.ts';
import { eventOpinionTarget, opinionsFor, videoUrl } from './Opinions.tsx';

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T03:00:00Z') });
});

const GEN = path.resolve(__dirname, '../../../data/generated');
const file = JSON.parse(
  readFileSync(path.join(GEN, 'future/opinions.json'), 'utf8'),
) as FutureOpinionsFile;
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const open = async (subpath: string) => {
  render(<FuturePage subpath={subpath} query={new URLSearchParams()} />);
  await screen.findByRole('table', undefined, { timeout: 5000 });
};
const opinions = async () => within(await screen.findByTestId('future-opinions'));

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const f = path.join(GEN, String(url).replace(/^.*?data\//, ''));
    return new Response(readFileSync(f, 'utf8'));
  });
  initRuntime({
    storage: createStorage(createMemoryBackend()),
    platform: { kind: 'web', info: { appVersion: '0' }, files: {} },
  } as never);
  await startFeatures([future]);
});
afterEach(cleanup);
afterAll(() => void vi.useRealTimers());

describe('유튜버 의견', () => {
  it('대상과 기한으로 고른다', () => {
    const o = (over: Partial<FutureOpinion>): FutureOpinion => ({
      ...file.items[0]!,
      target: { kind: 'event', id: 'a' },
      until: null,
      ...over,
    });
    const items = [
      o({}),
      o({ until: '2027-01-29' }),
      o({ target: { kind: 'banner', id: 'a' } }),
      o({ target: { kind: 'event', id: 'b' } }),
    ];
    const a = { kind: 'event', id: 'a' } as const;
    expect(opinionsFor({ items }, a, '2027-01-29')).toHaveLength(2);
    expect(opinionsFor({ items }, a, '2027-01-30')).toHaveLength(1);
    expect(opinionsFor(null, a, '2027-01-29')).toEqual([]);
    expect(eventOpinionTarget('pickup-b-1')).toEqual({ kind: 'banner', id: 'b-1' });
    expect(videoUrl('https://x/?v=1', 0)).toBe('https://x/?v=1&t=0s');
    expect(videoUrl('https://x/?v=1', null)).toBe('https://x/?v=1');
  });

  it('가리키는 픽업·일정이 모두 있다', () => {
    const data = {
      banner: JSON.parse(readFileSync(path.join(GEN, 'future/banners.json'), 'utf8')),
      event: JSON.parse(readFileSync(path.join(GEN, 'future/events.json'), 'utf8')),
    };
    for (const { target } of file.items)
      expect(data[target.kind].items.some((x: { id: string }) => x.id === target.id)).toBe(true);
  });

  it('영상으로 채운 대회는 모두 코스를 찾아 목표로 보낼 수 있다', () => {
    const read = (f: string) => JSON.parse(readFileSync(path.join(GEN, f), 'utf8'));
    const events = (read('future/events.json') as FutureEventsFile).items.filter((e) =>
      e.sources.some((s) => s.url?.includes('youtube.com')),
    );
    expect(events).toHaveLength(8);
    for (const e of events)
      expect(goalTargetFor(e, read('courses/index.json')), e.id).toMatchObject({ kind: 'race' });
  });

  it('픽업 상세: 채널, 올린 날, 계정 전제, 시각이 든 링크', async () => {
    await open('plan');
    const banner = futureData.value!.banners.items.find((b) => b.id === 'b-a28abe')!;
    const row = screen
      .getAllByTestId('future-banner-row')
      .find((r) => r.querySelector('strong')!.title === banner.name)!;
    // 표에는 넣지 않는다
    expect(row.textContent).not.toContain('나기');
    await click(row);
    const box = await opinions();
    const lines = box.getAllByRole('listitem').map((l) => l.textContent);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('10월 20일 영상');
    expect(lines[1]).toContain('일반 유저 기준');
    expect(lines[2]).toContain('추입 계정 기준');
    expect(box.getAllByRole('link')[1]!.getAttribute('href')).toBe(
      'https://www.youtube.com/watch?v=MMYi8-gnUR4&t=209s',
    );
  });

  it('대회 상세: 추천 주자와 각질', async () => {
    await open('events');
    await click(screen.getByRole('button', { name: /^챔피언스 미팅/ }));
    const row = screen.getAllByRole('row').find((r) => r.textContent!.includes('27년 1월 11일'))!;
    expect(row.textContent).toContain('교토 잔디 2000m');
    await click(row);
    const text = (await opinions()).getByRole('listitem').textContent;
    expect(text).toContain('스틸 인 러브선입');
    expect(text).toContain('러브즈 온리 유선입');
  });

  it('끝난 대회에는 [목표로 정하기]가 없고, 앞으로의 대회는 대회 목표로 보낸다', async () => {
    const sent: unknown[] = [];
    const off = intents.register('goal', {
      'goal.setActive': (p: unknown) => void sent.push(p),
    } as never);
    await open('events');
    await click(screen.getByRole('button', { name: /^챔피언스 미팅/ }));
    await click(screen.getByRole('switch', { name: '지난 일정 포함' }));
    const row = (date: string) =>
      screen.getAllByRole('row').find((r) => r.textContent!.startsWith(date))!;
    await click(row('10월 10일'));
    expect(screen.queryByRole('button', { name: '목표로 정하기' })).toBeNull();
    await click(row('27년 1월 11일'));
    await click(screen.getByRole('button', { name: '목표로 정하기' }));
    await vi.waitFor(() =>
      expect(sent).toMatchObject([{ race: { kind: 'competition', competitionId: 'cm40' } }]),
    );
    off();
  });
});
