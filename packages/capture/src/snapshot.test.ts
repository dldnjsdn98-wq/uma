/** [지금 화면 저장]: 마지막 프레임 한 장만 들고, 누를 때만 넘긴다 */
import { describe, expect, it, vi } from 'vitest';
import type { Frame, FrameSource } from '@uma/schema/capture';
import { createFrameKeeper, SNAPSHOT_MAX_AGE_MS } from './snapshot.ts';

function setup(android = false) {
  let time = 0;
  let front = false;
  const closed: number[] = [];
  const encode = vi.fn(async (image: ImageBitmap) => new Blob([String(image.width)]));
  const keeper = createFrameKeeper({ kind: 'display' } as FrameSource, {
    now: () => time,
    appInFront: android ? () => front : null,
    copy: async (f) =>
      ({ width: f.index, height: 1, close: () => closed.push(f.index) }) as unknown as ImageBitmap,
    encode,
  });
  const put = vi.fn(async (_png: Blob) => {});
  return {
    keeper,
    put,
    encode,
    closed,
    hold: (index: number) => keeper.hold({ index } as Frame),
    saved: async () => Promise.all(put.mock.calls.map(([b]) => b.text())),
    wait: (ms: number) => (time += ms),
    inFront: (on: boolean) => (front = on),
  };
}

describe('지금 화면 저장', () => {
  it('누르기 전에는 그림을 만들지도 넘기지도 않고, 마지막 한 장만 들고 있는다', async () => {
    const s = setup();
    for (const i of [1, 2, 3]) await s.hold(i);
    expect(s.closed).toEqual([1, 2]);
    expect(s.encode).not.toHaveBeenCalled();
    s.wait(1200);
    expect(await s.keeper.save(s.put)).toEqual({ status: 'saved', ageMs: 1200 });
    expect(await s.saved()).toEqual(['3']);
  });

  it('프레임이 없거나 오래됐으면 넘기지 않는다', async () => {
    const s = setup();
    expect(await s.keeper.save(s.put)).toEqual({ status: 'none' });
    await s.hold(1);
    s.wait(SNAPSHOT_MAX_AGE_MS + 1);
    expect(await s.keeper.save(s.put)).toEqual({ status: 'stale' });
    expect(s.put).not.toHaveBeenCalled();
  });

  it('연결이 끝나면 버리고, 그 뒤에 온 프레임도 들지 않는다', async () => {
    const s = setup();
    await s.hold(1);
    const late = s.hold(2);
    s.keeper.close();
    await late;
    await s.hold(3);
    expect([...s.closed].sort()).toEqual([1, 2]);
    expect(await s.keeper.save(s.put)).toEqual({ status: 'none' });
  });

  it('받는 쪽이 실패하면 알린다', async () => {
    const s = setup();
    await s.hold(1);
    s.put.mockRejectedValueOnce(new Error('가득 참'));
    expect(await s.keeper.save(s.put)).toEqual({ status: 'failed' });
  });

  describe('안드로이드: 우리 앱이 찍힌 화면은 남기지 않는다', () => {
    it('앱이 앞에 있으면, 게임으로 알아본 프레임만 앞의 것과 바꾼다', async () => {
      const s = setup(true);
      await s.hold(1);
      s.keeper.settle('training-hud');
      s.inFront(true);
      await s.hold(2);
      s.keeper.settle('other');
      // 분석이 실패해 화면 종류를 모르는 프레임
      await s.hold(3);
      await s.hold(4);
      await s.keeper.save(s.put);
      s.keeper.settle('training-event');
      await s.keeper.save(s.put);
      expect(await s.saved()).toEqual(['1', '4']);
      expect(s.closed).toEqual([2, 3, 1]);
    });

    it('못 알아본 게임 화면은 다음 프레임이 와야 남긴다: 앱이 열리는 순간의 화면은 초점보다 먼저 온다', async () => {
      const s = setup(true);
      await s.hold(1);
      s.keeper.settle('other');
      await s.hold(2); // 앱이 열리는 중이지만 아직 초점이 없다
      s.keeper.settle('other');
      s.inFront(true);
      await s.keeper.save(s.put);
      await s.hold(3);
      s.keeper.settle('other');
      await s.keeper.save(s.put);
      expect(await s.saved()).toEqual(['1', '1']);
      expect(s.closed).toEqual([2, 3]);
    });
  });
});
