// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyFactor } from '../engine/catalog.ts';
import { DEFAULT_SETTINGS, parseFriendList, type FilterSettings } from '../engine/index.ts';
import { App, type PageEnv } from './App.tsx';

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
    expect(env.saveSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ minWhite: 0, minG1: 0, recent: false }),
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
    const { env, doc, notify } = makeEnv({
      ...DEFAULT_SETTINGS,
      minWhite: 0,
      minG1: 0,
      recent: false,
    });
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
});
