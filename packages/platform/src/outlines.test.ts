import { describe, expect, it, vi } from 'vitest';
import type { AndroidBridge, AndroidOverlayBridge } from './android-bridge.ts';
import { createAndroidPlatform } from './android.ts';
import type { DesktopBridge } from './bridge.ts';
import { createElectronPlatform } from './electron.ts';
import {
  cleanLine,
  DETAIL_MAX,
  cleanOutlines,
  LINE_MAX,
  OUTLINE_MAX,
  type OverlayOutline,
} from './outlines.ts';

const outline = (x: number, y: number, w: number, h: number): OverlayOutline => ({
  rect: { x, y, w, h },
  tone: 'required',
  label: '필수',
});

const android = (
  setOutlines?: AndroidOverlayBridge['setOutlines'],
  setBubbleLine?: AndroidOverlayBridge['setBubbleLine'],
) =>
  createAndroidPlatform({
    appVersion: '1',
    os: 'Android',
    overlay: {
      onMessage: () => () => {},
      ...(setOutlines && { setOutlines }),
      ...(setBubbleLine && { setBubbleLine }),
    },
  } as unknown as AndroidBridge).overlay!;

describe('cleanOutlines', () => {
  it('프레임 밖은 잘라 내고 표시와 색은 그대로 둔다', () => {
    expect(cleanOutlines([outline(-0.25, 0.5, 0.5, 1)])).toEqual([outline(0, 0.5, 0.25, 0.5)]);
  });

  it('표시 자리(tag)도 프레임 안으로 맞추고, 쓸 수 없으면 tag만 뺀다(T26)', () => {
    const o = { ...outline(0, 0, 0.5, 0.5), tone: 'advice' as const };
    expect(cleanOutlines([{ ...o, tag: { x: 0.75, y: 0.5, w: 0.5, h: 0.25 } }])).toEqual([
      { ...o, tag: { x: 0.75, y: 0.5, w: 0.25, h: 0.25 } },
    ]);
    expect(cleanOutlines([{ ...o, tag: { x: 2, y: 0, w: 1, h: 1 } }])).toEqual([o]);
  });

  it('그릴 수 없는 값은 뺀다', () => {
    const bad = [
      outline(Number.NaN, 0, 1, 1),
      outline(0, 0, Infinity, 1),
      outline(0.1, 0.1, 0, 0.2),
      outline(0.5, 0.5, -0.1, 0.1),
      outline(1.2, 0, 0.5, 0.5),
    ];
    expect(cleanOutlines(bad)).toEqual([]);
  });

  it(`최대 ${OUTLINE_MAX}개`, () => {
    const many = Array.from({ length: OUTLINE_MAX + 5 }, () => outline(0, 0, 0.5, 0.5));
    expect(cleanOutlines(many)).toHaveLength(OUTLINE_MAX);
  });
});

describe('overlay.setOutlines', () => {
  it('안드로이드: 정리한 목록을 네이티브로 넘기고 결과를 돌려준다. 빈 목록은 지우기', async () => {
    const set = vi.fn(async () => true);
    const overlay = android(set);
    expect(await overlay.setOutlines([outline(0, 0, 0.5, 2), outline(0, 0, 0, 0)])).toBe(true);
    expect(set).toHaveBeenLastCalledWith([outline(0, 0, 0.5, 1)]);
    await overlay.setOutlines([]);
    expect(set).toHaveBeenLastCalledWith([]);
  });

  it('안드로이드: 네이티브가 지원하지 않거나 실패하면 false', async () => {
    expect(await android().setOutlines([outline(0, 0, 1, 1)])).toBe(false);
    const broken = android(async () => {
      throw new Error('x');
    });
    expect(await broken.setOutlines([outline(0, 0, 1, 1)])).toBe(false);
  });

  it('데스크톱: 아무 일도 하지 않고 false', async () => {
    const p = createElectronPlatform({ overlay: {} } as unknown as DesktopBridge);
    expect(await p.overlay!.setOutlines([outline(0, 0, 1, 1)])).toBe(false);
  });

  it('onOutlinesLost: 네이티브 알림을 넘기고 끊을 수 있다. 지원하지 않으면 조용하다', () => {
    let fire = () => {};
    const off = vi.fn();
    const overlay = createAndroidPlatform({
      appVersion: '1',
      os: 'Android',
      overlay: {
        onMessage: () => () => {},
        onOutlinesLost: (cb: () => void) => {
          fire = cb;
          return off;
        },
      },
    } as unknown as AndroidBridge).overlay!;
    const cb = vi.fn();
    const stop = overlay.onOutlinesLost(cb);
    fire();
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
    expect(off).toHaveBeenCalledTimes(1);

    expect(() => android().onOutlinesLost(cb)()).not.toThrow();
    const desktop = createElectronPlatform({ overlay: {} } as unknown as DesktopBridge);
    expect(() => desktop.overlay!.onOutlinesLost(cb)()).not.toThrow();
  });
});

describe('overlay.setBubbleLine(T26)', () => {
  it('글자를 다듬고 avoid를 프레임 안으로 맞춘다. 글자가 없으면 지우기', () => {
    const avoid: [number, number, number, number][] = [
      [0.5, 0.5, 1, 0.25],
      [0, 0, Number.NaN, 1],
    ];
    expect(cleanLine({ text: ' 추천: 휴식 ', avoid })).toEqual({
      text: '추천: 휴식',
      avoid: [[0.5, 0.5, 0.5, 0.25]],
    });
    expect(cleanLine({ text: '추천: 휴식', soft: avoid })).toMatchObject({
      avoid: [],
      soft: cleanLine({ text: '추천: 휴식', avoid })!.avoid,
    });
    expect(cleanLine({ text: '추천: 휴식', soft: [[2, 2, 1, 1]] })).not.toHaveProperty('soft');
    expect(cleanLine({ text: '추천: 휴식', detail: ' 체력이 40이라 ' })!.detail).toBe(
      '체력이 40이라',
    );
    expect(cleanLine({ text: '추천: 휴식', detail: ' ' })).not.toHaveProperty('detail');
    expect(cleanLine({ text: '추천', detail: '가'.repeat(DETAIL_MAX + 1) })!.detail).toHaveLength(
      DETAIL_MAX,
    );
    expect(cleanLine({ text: '가'.repeat(LINE_MAX + 1) })!.text).toHaveLength(LINE_MAX);
    expect(cleanLine({ text: '  ' })).toBeNull();
    expect(cleanLine(null)).toBeNull();
  });

  it('안드로이드: 네이티브로 넘기고 결과를 돌려준다. 지원하지 않거나 실패하면 false', async () => {
    const set = vi.fn(async () => true);
    expect(await android(undefined, set).setBubbleLine({ text: '추천: 외출' })).toBe(true);
    expect(set).toHaveBeenLastCalledWith({ text: '추천: 외출', avoid: [] });
    expect(await android(undefined, set).setBubbleLine(null)).toBe(true);
    expect(set).toHaveBeenLastCalledWith(null);
    expect(await android().setBubbleLine({ text: '추천: 외출' })).toBe(false);
    const broken = android(undefined, () => Promise.reject(new Error('x')));
    expect(await broken.setBubbleLine(null)).toBe(false);
  });

  it('데스크톱: 아무 일도 하지 않고 false', async () => {
    const p = createElectronPlatform({ overlay: {} } as unknown as DesktopBridge);
    expect(await p.overlay!.setBubbleLine({ text: '추천: 휴식' })).toBe(false);
  });
});
