// @vitest-environment jsdom
/** 앱 시작의 순서: 앞 페이지가 켜 둔 화면 공유를 끄고 → (필요하면) 폰 준비 → 앱 → 타일이 부탁한 연결 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({
  log: [] as string[],
  capturing: false,
  bubble: false,
  quick: false,
  stopFails: false,
}));

vi.mock('./native.ts', () => ({
  isNativeAndroid: () => true,
  syncSystemBars: () => {},
  createNativeBridge: async () => ({
    appVersion: '0',
    os: 'android',
    capture: {
      isRunning: async () => phone.capturing,
      start: async () => {
        phone.log.push('start');
        phone.capturing = true;
        return { started: true };
      },
      stop: async () => {
        phone.log.push('stop');
        if (phone.stopFails) throw new Error('x');
        phone.capturing = false;
      },
      onEnded: () => () => {},
    },
    overlay: {
      state: async () => ({ shown: phone.bubble, expanded: false, clickThrough: false }),
      hide: async () => void (phone.bubble = false),
      show: async () => (phone.bubble = true),
      setBadge: async () => {},
      setColorMode: async () => {},
      post: async () => {},
      onMessage: () => () => {},
      onState: () => () => {},
    },
    ocr: {},
    device: {
      permissions: async () => ({
        notifications: true,
        overlay: true,
        batteryUnrestricted: true,
        manufacturer: 'google',
        sdkInt: 36,
      }),
      takeQuickStart: async () => phone.quick,
    },
  }),
}));
vi.mock('@uma/app', () => ({ bootstrap: async () => void phone.log.push('app') }));
vi.mock('@uma/runtime', async (load) => ({
  ...(await load<object>()),
  intents: {
    // 육성 도우미가 화면을 연결하는 자리
    send: async (name: string) => {
      phone.log.push(name);
      const { createNativeBridge } = await import('./native.ts');
      await (await createNativeBridge()).capture.start();
    },
  },
}));

const start = async () => {
  vi.resetModules();
  document.body.innerHTML = '<div id="app"></div>';
  await import('./main.tsx');
};
const heading = () => document.querySelector('.android-setup h1');

beforeEach(() => {
  Object.assign(phone, {
    log: [],
    capturing: false,
    bubble: false,
    quick: false,
    stopFails: false,
  });
  localStorage.setItem('uma.android.setupSeen', '1');
});
afterEach(() => {
  document.body.innerHTML = '';
  history.replaceState(null, '', '#/');
});

it('연결한 채 폰 준비를 열면 그 화면 공유를 끝내고, 뒤로 나와도 꺼져 있다(D489)', async () => {
  location.hash = '#/settings';
  location.hash = '#/android-setup';
  Object.assign(phone, { capturing: true, bubble: true });
  await start();
  await vi.waitFor(() => expect(heading()).toBeTruthy());
  expect(phone).toMatchObject({ capturing: false, bubble: false });
  // 처리한 것이 앱에 알려질 때까지 다시 보낸다: 화면이 뜬 직후에는 아직 듣지 않을 수 있다
  await vi.waitFor(() => {
    const back = new CustomEvent('uma:back', { cancelable: true });
    window.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
  });
  await vi.waitFor(() => expect(phone.log).toEqual(['stop', 'app']));
  expect(location.hash).toBe('#/settings');
  expect(phone.capturing).toBe(false);
});

it('다른 까닭으로 새로 불러와도 끄고, 끄지 못해도 앱은 뜬다', async () => {
  phone.capturing = true;
  await start();
  await vi.waitFor(() => expect(phone.log).toEqual(['stop', 'app']));

  Object.assign(phone, { log: [], capturing: true, stopFails: true });
  await start();
  await vi.waitFor(() => expect(phone.log).toEqual(['stop', 'app']));
});

it('타일이 부탁한 연결은 그 뒤에 켜지므로 끄지 않는다', async () => {
  Object.assign(phone, { capturing: true, quick: true });
  await start();
  await vi.waitFor(() => expect(phone.log).toEqual(['stop', 'app', 'training.connect', 'start']));
  expect(phone.capturing).toBe(true);
});

it('켜 둔 화면 공유가 없으면 버블을 그대로 둔다', async () => {
  phone.bubble = true;
  await start();
  await vi.waitFor(() => expect(phone.log).toContain('app'));
  expect(phone.bubble).toBe(true);
});
