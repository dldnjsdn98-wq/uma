/** 화면 연결이 밖에서 끝났을 때(D91): 육성 도우미가 같은 공유를 끊어도 가져오기가 연결된 것처럼 남지 않는다 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endedEmitter, type FrameSource } from '@uma/capture';
import { applyEvent } from './live-review.ts';

vi.mock('@uma/workers/vision', () => ({
  absoluteAssetBase: (s: string) => s,
  frameAnalyzerClient: () => ({ reset() {}, release() {} }),
}));
vi.mock('@uma/workers/ocr', () => ({ ocrEngine: () => null }));
vi.mock('./live-dictionaries.ts', () => ({
  factorDictionary: async () => [],
  supportNameList: async () => [],
}));
vi.mock('@uma/runtime', async (orig) => {
  const { signal } = await import('@preact/signals');
  const { liveStore } = await import('./live-store.ts');
  return {
    ...(await orig<object>()),
    persisted: () => ({
      value: signal(liveStore.defaults()),
      loaded: signal(true),
      update: async () => undefined,
    }),
  };
});

/** 회차 추천의 계산은 인자 평가의 몫이다 */
vi.mock('@uma/feature-factors/selectors', async (orig) => ({
  ...(await orig<object>()),
  rerollPickFor: () => ({ title: '추천', text: '', more: null, note: null, kind: 'pick' }),
}));

const { ended, live, pauseLive, resetLive, session, startLive, stopLive } =
  await import('./live-state.ts');
const { saved } = await import('./live-saved.ts');
const { onReroll, rerollPick } = await import('./reroll-state.ts');

/** 프레임은 오지 않고 끝날 때까지 기다리는 소스 */
function source(kind: FrameSource['kind']) {
  const e = endedEmitter();
  let wake = () => {};
  const finish = (reason: 'stopped' | 'ended' | 'error') => {
    e.fire(reason);
    wake();
  };
  const src: FrameSource = {
    kind,
    label: '화면',
    // eslint-disable-next-line require-yield
    async *frames() {
      await new Promise<void>((r) => (wake = r));
    },
    stop: () => finish('stopped'),
    onEnded: e.on,
  };
  return { src, finish };
}

afterEach(() => stopLive());

describe('화면 연결 끝', () => {
  it.each([
    ['다른 화면이 공유를 끊음', 'stopped', 'ended'],
    ['시스템이 끝냄', 'ended', 'ended'],
    ['오류', 'error', 'error'],
  ] as const)('%s: 연결을 풀고 끊긴 상태로 바꾼다', async (_name, reason, want) => {
    const { src, finish } = source('android');
    await startLive(src);
    expect(session.value?.source).toBe(src);
    finish(reason);
    expect(session.value).toBeNull();
    expect(ended.value).toBe(want);
  });

  it('여기서 직접 끊으면 끊김 안내를 띄우지 않는다', async () => {
    const { src } = source('android');
    await startLive(src);
    stopLive();
    expect(session.value).toBeNull();
    expect(ended.value).toBeNull();
  });

  it('일시정지했다가 다시 시작해도, 다시 읽기 전에는 앞의 회차 추천을 보이지 않는다', async () => {
    await startLive(source('android').src);
    onReroll({
      ...{ type: 'factor-reroll', at: 1, key: 'k', set: 1, round: 4, total: 1, complete: true },
      page: { index: 0, count: 5 },
      rows: [{ index: 0, name: '스피드', stars: 3, color: 'blue', sure: true, raw: [] }],
    });
    expect(rerollPick.value).not.toBeNull();
    pauseLive(true);
    pauseLive(false);
    expect(rerollPick.value).toBeNull();
  });

  it('목록을 비워도 읽기는 이어지고, 목록과 저장한 기억만 비운다(D480)', async () => {
    const { src, finish } = source('android');
    await startLive(src);
    const forget = vi.spyOn(session.value!.pipeline, 'forget');
    live.value = applyEvent(live.value, {
      ...{ type: 'factor', at: 1, key: 'f', name: '스피드', stars: 3, color: 'blue' },
      ...{ conflict: false, votes: { name: 3, stars: 3, total: 3 }, raw: [] },
    });
    saved.value = [{ id: 'i1', person: null, cardId: null, factors: [], rows: [] }];
    resetLive();
    expect(live.value.factors.size).toBe(0);
    expect(saved.value).toEqual([]);
    expect(session.value?.source).toBe(src);
    expect(forget).toHaveBeenCalledWith(['factor-reroll']);
    // 연결은 전처럼 끊긴다
    finish('ended');
    expect(session.value).toBeNull();
  });

  it('새 소스로 바꾸면 앞 소스가 끝난 것으로 새 연결을 풀지 않는다', async () => {
    const a = source('android');
    const b = source('android');
    await startLive(a.src);
    await startLive(b.src);
    a.finish('ended');
    expect(session.value?.source).toBe(b.src);
    expect(ended.value).toBeNull();
  });

  it('이름 사전을 읽는 사이 공유가 끝나도 끊긴 상태로 바꾼다', async () => {
    const { src, finish } = source('android');
    const starting = startLive({
      ...src,
      // 이미 끝난 소스: 알림은 지나갔고 프레임도 없다
      // eslint-disable-next-line require-yield
      async *frames() {
        return;
      },
    });
    finish('stopped');
    await starting;
    await vi.waitFor(() => expect(session.value).toBeNull());
    expect(ended.value).toBe('ended');
  });

  it('녹화 영상은 끝까지 읽어도 연결을 남겨 "끝까지 읽었어요"를 보인다', async () => {
    const { src, finish } = source('video');
    await startLive(src);
    finish('ended');
    expect(session.value?.source).toBe(src);
    expect(ended.value).toBe('ended');
  });
});
