// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { createWebPlatform, type Platform, type UpdateStatus } from '@uma/platform';
import { DesktopSettings, updateStatusText } from './DesktopSettings.tsx';

afterEach(cleanup);

function desktop(initial: UpdateStatus) {
  let push: (s: UpdateStatus) => void = () => {};
  const updater = {
    status: vi.fn(async () => initial),
    onStatus: vi.fn((cb: (s: UpdateStatus) => void) => {
      push = cb;
      return () => {};
    }),
    check: vi.fn(async () => {}),
    getChannel: vi.fn(async () => 'stable' as const),
    setChannel: vi.fn(async () => {}),
    installAndRestart: vi.fn(),
  };
  const folders = {
    get: vi.fn(async () => ({
      data: '/home/a/data',
      backup: null,
      logs: '/home/a/data/logs',
      screenshots: null,
    })),
    choose: vi.fn(async () => ({
      data: '/home/a/data',
      backup: '/b',
      logs: '/home/a/data/logs',
      screenshots: null,
    })),
    open: vi.fn(async () => {}),
  };
  const platform = { ...createWebPlatform(), kind: 'desktop', updater, folders } as Platform;
  return { platform, updater, folders, push: (s: UpdateStatus) => push(s) };
}

describe('설정 > 데스크톱', () => {
  it('웹판에는 그리지 않는다', () => {
    const { container } = render(<DesktopSettings platform={createWebPlatform()} />);
    expect(container.textContent).toBe('');
  });

  it('업데이트 확인·진행·설치, 채널 바꾸기', async () => {
    const d = desktop({ state: 'latest', checkedAt: 1 });
    render(<DesktopSettings platform={d.platform} />);
    expect(await screen.findByText('최신 버전이에요')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '업데이트 확인' }));
    expect(d.updater.check).toHaveBeenCalled();

    act(() => d.push({ state: 'downloading', version: '1.2.0', percent: 30 }));
    expect(screen.getByText('1.2.0 내려받는 중')).toBeTruthy();
    act(() => d.push({ state: 'ready', version: '1.2.0' }));
    fireEvent.click(screen.getByRole('button', { name: '다시 시작해 설치' }));
    expect(d.updater.installAndRestart).toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('radio', { name: '베타' }));
    expect(d.updater.setChannel).toHaveBeenCalledWith('beta');
  });

  it('업데이트 확인에 실패하면 오류 내용을 도움말로 열어 볼 수 있다(키보드 초점, 화면 읽기)', async () => {
    const d = desktop({ state: 'error', message: '서버에 연결하지 못했어요' });
    render(<DesktopSettings platform={d.platform} />);
    expect(await screen.findByText('확인하지 못했어요')).toBeTruthy();
    const help = screen.getByRole('button', { name: '업데이트 오류 내용' });
    const text = document.getElementById(help.getAttribute('aria-describedby')!)!;
    expect(text.textContent).toBe('서버에 연결하지 못했어요');
    expect(text.hidden).toBe(true);
    fireEvent.click(help);
    expect(text.hidden).toBe(false);
  });

  it('폴더 경로를 보여 주고 백업 폴더를 고른다', async () => {
    const d = desktop({ state: 'idle' });
    render(<DesktopSettings platform={d.platform} />);
    expect(await screen.findByText('/home/a/data')).toBeTruthy();
    expect(screen.getByText('정하지 않음')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '고르기' }));
    expect(await screen.findByText('/b')).toBeTruthy();
    expect(d.folders.choose).toHaveBeenCalledWith('backup');
  });

  it('상태 문구', () => {
    expect(updateStatusText({ state: 'unsupported' })).toBe('설치본에서만 돼요');
    expect(updateStatusText({ state: 'error', message: 'x' })).toBe('확인하지 못했어요');
  });
});
