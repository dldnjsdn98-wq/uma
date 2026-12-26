/** [지금 화면 저장]: 마지막 프레임 한 장만 들고, 누를 때만 넘긴다 */
import { describe, expect, it, vi } from 'vitest';
import type { Frame, ScreenKind } from '@uma/schema/capture';
import { APP_OPENING_MS, createFrameKeeper, SNAPSHOT_MAX_AGE_MS } from './snapshot.ts';

function setup() {
  let time = 0;
  const closed: number[] = [];
  const encode = vi.fn(async (image: ImageBitmap) => new Blob([String(image.width)]));
  const keeper = createFrameKeeper({
    now: () => time,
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
    /** 안드로이드 프레임 하나. at = 찍은 때이자 받은 때, front = 우리 앱이 앞에 있었는지 */
    async see(index: number, at: number, kind: ScreenKind | null, front = false) {
      time = at;
      await keeper.hold({ index, at, appInFront: front } as Frame);
      if (kind) keeper.settle(kind);
    },
  };
}

describe('지금 화면 저장', () => {
  it('누르기 전에는 그림을 만들지도 넘기지도 않고, 마지막 한 장만 들고 있는다', async () => {
    const s = setup();
    for (const i of [1, 2, 3]) await s.hold(i);
    expect(s.closed).toEqual([1, 2]);
    expect(s.encode).not.toHaveBeenCalled();
    s.wait(1200);
    expect(await s.keeper.save(s.put)).toEqual({
      status: 'saved',
      ageMs: 1200,
      exact: true,
    });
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

  describe('안드로이드: 우리 앱이 찍힌 화면은 남기지 않고, 모르는 게임 화면은 남긴다', () => {
    it('모르는 화면을 5초 보다가 앱을 열면 그 화면을 저장한다(D343)', async () => {
      const s = setup();
      await s.see(1, 0, 'training-hud');
      for (const [i, at] of [1000, 3000, 5000].entries()) await s.see(2 + i, at, 'other');
      // 앱이 열렸다. 그 뒤로는 우리 앱만 찍힌다
      await s.see(9, 6000, 'other', true);
      await s.see(10, 8000, 'other', true);
      expect(await s.keeper.save(s.put)).toEqual({ status: 'saved', ageMs: 5000, exact: false });
      expect(await s.saved()).toEqual(['3']);
    });

    it('앱이 열리는 순간과, 돌아오며 지나는 최근 앱 화면은 남기지 않고 언제 것인지 알린다', async () => {
      const s = setup();
      await s.see(1, 0, 'training-hud');
      await s.see(2, 500, 'other'); // 최근 앱 화면
      await s.see(3, 1500, 'other'); // 앱이 열리는 움직임
      await s.see(4, 500 + APP_OPENING_MS - 1, 'other', true);
      expect(await s.keeper.save(s.put)).toMatchObject({ status: 'saved', exact: false });
      expect(await s.saved()).toEqual(['1']);
      expect(s.closed).toEqual([3, 2, 4]);
    });

    it('앱이 앞에 나온 프레임이 늦게 와도, 그 바로 앞의 모르는 화면은 남기지 않는다', async () => {
      const s = setup();
      await s.see(1, 0, 'training-hud');
      await s.see(2, 1000, 'other'); // 앱이 열리는 움직임
      await s.see(3, 1000 + APP_OPENING_MS * 2, 'other', true);
      await s.keeper.save(s.put);
      expect(await s.saved()).toEqual(['1']);
    });

    it('게임으로 알아본 화면은 앱이 앞에 있어도(화면 분할) 바로 남긴다', async () => {
      const s = setup();
      await s.see(1, 0, 'other');
      await s.see(2, 500, 'training-event', true);
      expect(await s.keeper.save(s.put)).toEqual({ status: 'saved', ageMs: 0, exact: true });
      // 화면 분할의 모르는 화면은 우리 앱인지 게임인지 몰라 남기지 않고, 더 앞의 것임을 알린다
      await s.see(3, 1000, 'other', true);
      expect(await s.keeper.save(s.put)).toEqual({ status: 'saved', ageMs: 500, exact: false });
      expect(await s.saved()).toEqual(['2', '2']);
    });

    it('분석이 실패한 프레임은 버리고, 끊으면 모두 버린다', async () => {
      const s = setup();
      await s.see(1, 0, null);
      await s.see(2, 100, 'other');
      await s.see(3, 200, null);
      expect(await s.keeper.save(s.put)).toEqual({ status: 'none' });
      s.keeper.close();
      expect([...s.closed].sort()).toEqual([1, 2, 3]);
    });
  });
});
