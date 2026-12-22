// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyFactor } from '../engine/catalog.ts';
import { DEFAULT_SETTINGS, parseFriendList, type FilterSettings } from '../engine/index.ts';
import { App } from './App.tsx';
import type { PageEnv } from './env.ts';

const HTML = readFileSync(
  resolve(import.meta.dirname, '../../../../fixtures/inven-friends/friends-sample.html'),
  'utf8',
);

function makeEnv(stored?: unknown) {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  let notify = () => {};
  const env: PageEnv = {
    classify: classifyFactor,
    scan: () => parseFriendList(doc, 'https://uma.inven.co.kr/dataninfo/friends/'),
    watch: (cb) => {
      notify = cb;
      return () => {};
    },
    reveal: vi.fn(),
    toSearch: vi.fn(),
    toBottom: vi.fn(),
    loadSettings: () => Promise.resolve(stored),
    saveSettings: vi.fn<(s: FilterSettings) => void>(),
    now: () => new Date('2026-12-10T12:00:00+09:00'),
  };
  return { env, doc, notify: () => notify() };
}

afterEach(cleanup);

/** 조건을 모두 푼 설정(fixture 6건이 모두 통과) */
const ALL = { ...DEFAULT_SETTINGS, minWhite: 0, minG1: 0, recent: false };

describe('확장 패널', () => {
  it('기본 조건으로 버튼에 일치/전체 수를 보여 준다', async () => {
    render(<App env={makeEnv().env} />);
    // 기본: 대표 흰 30종·GⅠ 18승·2026-10-10 이후 → fixture에서는 0건
    expect(await screen.findByRole('button', { name: /인자 필터 0\/6/ })).toBeTruthy();
  });

  it('조건을 바꾸면 결과가 바뀌고 저장된다', async () => {
    const { env } = makeEnv();
    render(<App env={env} />);
    fireEvent.click(screen.getByRole('button', { name: /인자 필터/ }));
    fireEvent.input(screen.getByLabelText('흰인자 종류'), { target: { value: '0' } });
    fireEvent.input(screen.getByLabelText('GⅠ 승수'), { target: { value: '0' } });
    expect(screen.getByRole('status').textContent).toBe('6건 중 5건'); // 08-20 게시물은 기간 밖
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('status').textContent).toBe('6건 중 6건');
    // 저장은 저장된 조건을 불러온 뒤에 한다
    await waitFor(() =>
      expect(env.saveSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({ minWhite: 0, minG1: 0, recent: false }),
      ),
    );
    expect(screen.getAllByRole('img', { name: /^대표 / }).length).toBe(6);
  });

  it('저장된 조건을 불러오고, 원문 버튼은 게시물로 이동한다', async () => {
    const { env } = makeEnv({ ...DEFAULT_SETTINGS, minWhite: 0, minG1: 22, recent: false });
    render(<App env={env} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /인자 필터 2\/6/ })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole('button', { name: /인자 필터/ }));
    fireEvent.click(screen.getByRole('button', { name: /티엠 오페라 오 원문/ }));
    expect(env.reveal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('complementary', { hidden: true }).hidden).toBe(true);
  });

  it('페이지 목록이 바뀌면 다시 읽는다', async () => {
    const { env, doc, notify } = makeEnv(ALL);
    render(<App env={env} />);
    await waitFor(() => screen.getByRole('button', { name: /인자 필터 6\/6/ }));
    doc.querySelector('section[data-article-idx="900001"]')?.remove();
    notify();
    await waitFor(() => screen.getByRole('button', { name: /인자 필터 5\/5/ }));
  });

  it('Esc로 닫는다', () => {
    render(<App env={makeEnv().env} />);
    fireEvent.click(screen.getByRole('button', { name: /인자 필터/ }));
    const panel = screen.getByRole('complementary');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(panel.hidden).toBe(true);
  });

  const openPanel = async (label: RegExp) =>
    fireEvent.click(await screen.findByRole('button', { name: label }));

  it('열면 닫기 버튼, 닫으면 필터 버튼으로 초점을 옮긴다', async () => {
    render(<App env={makeEnv().env} />);
    await openPanel(/인자 필터/);
    const close = screen.getByRole('button', { name: '닫기' });
    await waitFor(() => expect(document.activeElement).toBe(close));
    fireEvent.click(close);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /인자 필터/ })),
    );
  });

  it('인벤 검색·목록 더 불러오기는 패널을 닫고 페이지를 움직인다', async () => {
    const { env } = makeEnv();
    render(<App env={env} />);
    const panel = screen.getByRole('complementary', { hidden: true });
    await openPanel(/인자 필터/);
    fireEvent.click(screen.getByRole('button', { name: '인벤 검색' }));
    expect(env.toSearch).toHaveBeenCalledTimes(1);
    expect(panel.hidden).toBe(true);
    await openPanel(/인자 필터/);
    fireEvent.click(screen.getByRole('button', { name: '목록 더 불러오기' }));
    expect(env.toBottom).toHaveBeenCalledTimes(1);
    expect(panel.hidden).toBe(true);
  });

  it('기본 조건으로 되돌리고 저장한다', async () => {
    const { env } = makeEnv(ALL);
    render(<App env={env} />);
    await openPanel(/인자 필터 6\/6/);
    fireEvent.click(screen.getByRole('button', { name: '기본 조건' }));
    expect(screen.getByRole('status').textContent).toBe('6건 중 0건');
    expect(screen.getByText('조건에 맞는 친구가 없어요')).toBeTruthy();
    expect(env.saveSettings).toHaveBeenLastCalledWith(DEFAULT_SETTINGS);
  });

  it('집계 범위·GⅠ 대상·청인자 조건을 저장한다', async () => {
    const { env } = makeEnv(ALL);
    render(<App env={env} />);
    await openPanel(/인자 필터 6\/6/);
    fireEvent.click(screen.getByRole('radio', { name: '대표+부모' }));
    fireEvent.click(screen.getByRole('radio', { name: '대표·부모 각각' }));
    fireEvent.click(screen.getByRole('button', { name: '청·적인자' }));
    fireEvent.change(screen.getByLabelText('청인자'), { target: { value: '스피드' } });
    fireEvent.input(screen.getAllByLabelText('최소 별')[0]!, { target: { value: '99' } });
    expect(env.saveSettings).toHaveBeenLastCalledWith({
      ...ALL,
      scope: 'total',
      g1Scope: 'each',
      blue: { name: '스피드', minStars: 9 },
    });
  });

  it('결과를 50건씩 보여 주고 조건을 바꾸면 처음 50건으로 돌아간다', async () => {
    const { env, doc } = makeEnv(ALL);
    const source = doc.querySelector('section[data-article-idx="900001"]')!;
    for (let i = 0; i < 54; i++) {
      const copy = source.cloneNode(true) as Element;
      copy.setAttribute('data-article-idx', String(910000 + i));
      source.after(copy);
    }
    render(<App env={env} />);
    await openPanel(/인자 필터 60\/60/);
    const shown = () => document.querySelectorAll('.ext-result').length;
    expect(shown()).toBe(50);
    fireEvent.click(screen.getByText('결과 50건 더'));
    expect(shown()).toBe(60);
    expect(screen.queryByText('결과 50건 더')).toBeNull();
    fireEvent.input(screen.getByLabelText('공통 스킬 종류'), { target: { value: '1' } });
    expect(shown()).toBe(50);
  });

  it('읽지 못한 게시물 수와 빈 목록을 알린다', async () => {
    const { env, doc } = makeEnv(ALL);
    for (const li of doc.querySelectorAll('li.total-view')) li.remove();
    render(<App env={env} />);
    await openPanel(/인자 필터 0\/0/);
    expect(screen.getByText('형식 미확인 6건')).toBeTruthy();
    expect(screen.getByText('이 페이지에서 친구 목록을 찾지 못했어요')).toBeTruthy();
  });

  const colorTrigger = () => screen.getByRole('button', { name: '청·적인자' });

  it('저장된 청·적인자 조건이 있으면 영역을 펼친 채로 연다', async () => {
    const { env } = makeEnv({ ...ALL, blue: { name: '스피드', minStars: 1 } });
    render(<App env={env} />);
    await openPanel(/인자 필터/);
    await waitFor(() => expect(colorTrigger().getAttribute('aria-expanded')).toBe('true'));
    expect((screen.getByLabelText('청인자') as HTMLSelectElement).value).toBe('스피드');
    // 조건을 지워도 고치던 영역이 저절로 닫히지 않는다
    fireEvent.click(screen.getByRole('button', { name: '기본 조건' }));
    expect(colorTrigger().getAttribute('aria-expanded')).toBe('true');
  });

  it('저장된 청·적인자 조건이 없으면 영역을 닫아 둔다', async () => {
    render(<App env={makeEnv(ALL).env} />);
    await openPanel(/인자 필터 6\/6/);
    expect(colorTrigger().getAttribute('aria-expanded')).toBe('false');
  });

  /** 저장된 조건을 원할 때 돌려주는 환경 */
  function makeSlowEnv() {
    const made = makeEnv();
    let finish!: { resolve: (raw: unknown) => void; reject: (e: Error) => void };
    const loading = new Promise<unknown>((resolve, reject) => (finish = { resolve, reject }));
    made.env.loadSettings = () => loading;
    return { env: made.env, ...finish };
  }
  const valueOf = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

  it('불러오기 전에 바꾼 조건은 지키고 나머지는 저장된 값을 쓴다', async () => {
    const { env, resolve: load } = makeSlowEnv();
    render(<App env={env} />);
    await openPanel(/인자 필터/);
    fireEvent.input(screen.getByLabelText('흰인자 종류'), { target: { value: '5' } });
    // 저장된 값을 모르는 동안에는 기본값으로 덮어쓰지 않는다
    expect(env.saveSettings).not.toHaveBeenCalled();
    load({ ...ALL, minSkills: 7 });
    await waitFor(() => expect(valueOf('공통 스킬 종류')).toBe('7'));
    expect(valueOf('흰인자 종류')).toBe('5');
    expect(env.saveSettings).toHaveBeenCalledTimes(1);
    expect(env.saveSettings).toHaveBeenLastCalledWith({ ...ALL, minSkills: 7, minWhite: 5 });
  });

  it('불러오기 전에 별만 바꾸면 저장된 청인자 종류는 지킨다', async () => {
    const { env, resolve: load } = makeSlowEnv();
    render(<App env={env} />);
    await openPanel(/인자 필터/);
    fireEvent.click(colorTrigger());
    fireEvent.input(screen.getAllByLabelText('최소 별')[0]!, { target: { value: '3' } });
    load({ ...ALL, blue: { name: '스피드', minStars: 1 } });
    await waitFor(() =>
      expect(env.saveSettings).toHaveBeenLastCalledWith({
        ...ALL,
        blue: { name: '스피드', minStars: 3 },
      }),
    );
    expect(valueOf('청인자')).toBe('스피드');
  });

  it('불러오기 전에 화면이 내려가도 바꾼 조건을 저장한다', async () => {
    const { env, resolve: load } = makeSlowEnv();
    const { unmount } = render(<App env={env} />);
    await openPanel(/인자 필터/);
    fireEvent.input(screen.getByLabelText('흰인자 종류'), { target: { value: '5' } });
    unmount();
    load(ALL);
    await waitFor(() => expect(env.saveSettings).toHaveBeenLastCalledWith({ ...ALL, minWhite: 5 }));
  });

  it('불러오지 못해도 그 전에 바꾼 조건을 저장한다', async () => {
    const { env, reject: fail } = makeSlowEnv();
    render(<App env={env} />);
    await openPanel(/인자 필터/);
    fireEvent.input(screen.getByLabelText('흰인자 종류'), { target: { value: '5' } });
    fail(new Error('storage'));
    await waitFor(() =>
      expect(env.saveSettings).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, minWhite: 5 }),
    );
    expect(valueOf('흰인자 종류')).toBe('5');
  });

  it('조건을 바꾸지 않았으면 불러온 뒤 저장하지 않는다', async () => {
    const { env } = makeEnv(ALL);
    render(<App env={env} />);
    await screen.findByRole('button', { name: /인자 필터 6\/6/ });
    expect(env.saveSettings).not.toHaveBeenCalled();
  });
});
