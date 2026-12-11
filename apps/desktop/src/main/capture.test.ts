import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.ts';
import { createCaptureService, type DesktopSourceLike } from './capture.ts';

const thumb = (empty = false) => ({
  isEmpty: () => empty,
  toDataURL: () => 'data:image/png;base64,AA',
});

function setup(sources: DesktopSourceLike[] | (() => DesktopSourceLike[])) {
  let remembered: string | undefined = 'umamusume';
  let t = 0;
  let calls = 0;
  const svc = createCaptureService({
    getSources: async () => {
      calls++;
      return typeof sources === 'function' ? sources() : sources;
    },
    retryDelayMs: 0,
    remembered: () => remembered,
    remember: (n) => (remembered = n),
    grantTtlMs: 1000,
    now: () => t,
  });
  return {
    svc,
    get remembered() {
      return remembered;
    },
    tick: (ms: number) => (t += ms),
    get calls() {
      return calls;
    },
  };
}

describe('게임 창 캡처 서비스', () => {
  const sources = [
    { id: 'window:11:0', name: 'umamusume', thumbnail: thumb() },
    { id: 'window:12:0', name: '메모장', thumbnail: thumb(true) },
    { id: 'screen:0:0', name: '화면 1' },
  ];

  it('목록: 창·화면 구분, 기억한 창 표시, 빈 썸네일은 뺀다', async () => {
    const { svc } = setup(sources);
    expect(await svc.list()).toEqual([
      {
        id: 'window:11:0',
        name: 'umamusume',
        kind: 'window',
        thumbnail: 'data:image/png;base64,AA',
        remembered: true,
      },
      { id: 'window:12:0', name: '메모장', kind: 'window' },
      { id: 'screen:0:0', name: '화면 1', kind: 'screen' },
    ]);
  });

  it('고른 창만 한 번 허락하고, 창 이름을 기억한다', async () => {
    const s = setup(sources);
    expect(await s.svc.take()).toBeNull(); // 고르지 않으면 거부
    expect(await s.svc.select('window:99:0')).toBe(false);
    expect(await s.svc.select(42)).toBe(false);
    expect(await s.svc.select('window:12:0')).toBe(true);
    expect(s.remembered).toBe('메모장');
    expect((await s.svc.take())?.id).toBe('window:12:0');
    expect(await s.svc.take()).toBeNull(); // 한 번만
  });

  it('화면 전체를 고르면 창 이름은 바꾸지 않고, 허락은 시간이 지나면 사라진다', async () => {
    const s = setup(sources);
    await s.svc.select('screen:0:0');
    expect(s.remembered).toBe('umamusume');
    s.tick(2000);
    expect(await s.svc.take()).toBeNull();
    s.svc.forget();
    expect(s.svc.remembered()).toBeNull();
  });

  it('나열이 가끔 빈 목록이어도(X11·가상 화면) 목록에서 고른 창은 허락이 흔들리지 않는다', async () => {
    // 실제 Xvfb에서 getSources가 [] 와 [화면]을 번갈아 돌려줬다(e2e 간헐 실패의 원인)
    let n = 0;
    const flaky = () => (n++ % 2 === 0 ? [] : [{ id: 'screen:400:0', name: 'Entire screen' }]);
    const s = setup(flaky);
    const list = await s.svc.list(); // 빈 목록이면 다시 묻는다
    expect(list.map((x) => x.id)).toEqual(['screen:400:0']);
    const before = s.calls;
    expect(await s.svc.select('screen:400:0')).toBe(true); // 최근 목록에서 찾음(다시 나열 안 함)
    expect((await s.svc.take())?.id).toBe('screen:400:0'); // 고를 때 얻은 객체를 그대로
    expect(s.calls).toBe(before);
  });

  it('최근 목록이 오래됐거나 없으면 다시 나열해 확인하고, 목록에 없는 창은 거부', async () => {
    const s = setup(sources);
    expect(await s.svc.select('window:11:0')).toBe(true); // 목록 없이 바로 고름 → 나열해 확인
    expect(s.calls).toBe(1);
    await s.svc.list();
    s.tick(61_000);
    const before = s.calls;
    expect(await s.svc.select('window:12:0')).toBe(true);
    expect(s.calls).toBe(before + 1);
    expect(await s.svc.select('window:nope')).toBe(false);
    // 계속 비어 있으면 몇 번만 묻고 포기한다
    const empty = setup([]);
    expect(await empty.svc.list()).toEqual([]);
    expect(empty.calls).toBe(3);
  });

  it('설정 파일의 창 이름 검증', () => {
    expect(parseConfig({ captureWindow: 'umamusume' }).captureWindow).toBe('umamusume');
    expect(parseConfig({ captureWindow: 3 }).captureWindow).toBeUndefined();
    expect(parseConfig({ captureWindow: 'x'.repeat(300) }).captureWindow).toBeUndefined();
  });
});
