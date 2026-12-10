import { describe, expect, it, vi } from 'vitest';
import { bytesToBase64 } from '@uma/core';
import type { RgbaPixels } from '@uma/schema/capture';
import { selectProfile } from '@uma/vision';
import { androidFrameSource, type AndroidEncodedFrame, type AndroidFramePort } from './android.ts';
import { loadPhoneProfiles, loadScreenProfiles } from './profiles.ts';

const px = (w: number, h: number): RgbaPixels => ({
  width: w,
  height: h,
  data: new Uint8Array(w * h * 4),
});

/** 정해진 순서로 프레임(또는 시간 초과 null)을 내는 가짜 네이티브 다리 */
function fakePort(script: (AndroidEncodedFrame | null | 'end' | 'throw')[]) {
  let endCb: ((r: 'stopped' | 'ended' | 'error') => void) | null = null;
  const calls: number[] = [];
  const port: AndroidFramePort & { stopped: number } = {
    stopped: 0,
    async nextFrame({ afterSeq }) {
      calls.push(afterSeq);
      const step = script.shift();
      if (step === undefined || step === 'end') {
        endCb?.('ended');
        return null;
      }
      if (step === 'throw') throw new Error('bridge');
      return step;
    },
    stop() {
      port.stopped++;
    },
    onEnded(cb) {
      endCb = cb;
      return () => (endCb = null);
    },
  };
  return { port, calls };
}

const frame = (seq: number, at: number): AndroidEncodedFrame => ({
  seq,
  at,
  width: 36,
  height: 78,
  mime: 'image/png',
  data: bytesToBase64(new Uint8Array([seq])),
});

describe('androidFrameSource', () => {
  it('새 프레임만 차례로 내고, 시간 초과(null)·같은 순번은 건너뛴다', async () => {
    const { port, calls } = fakePort([frame(1, 0), null, frame(1, 0), frame(3, 900), 'end']);
    const decoded: number[] = [];
    const src = androidFrameSource(port, {
      decode: async (bytes) => {
        decoded.push(bytes[0]!);
        return px(36, 78);
      },
    });
    const ended = vi.fn();
    src.onEnded!(ended);
    const out = [];
    for await (const f of src.frames()) out.push(f);
    expect(src.kind).toBe('android');
    expect(out.map((f) => [f.index, f.at])).toEqual([
      [0, 0],
      [1, 900],
    ]);
    expect(out[0]!.height).toBe(78);
    expect(decoded).toEqual([1, 3]);
    // 직전에 받은 순번을 넘겨 그 뒤 프레임만 요청한다
    expect(calls).toEqual([0, 1, 1, 1, 3]);
    expect(ended).toHaveBeenCalledWith('ended');
  });

  it('stop()은 네이티브 세션을 끝내고 반복을 멈춘다', async () => {
    const { port } = fakePort([frame(1, 0), frame(2, 400), frame(3, 800)]);
    const src = androidFrameSource(port, { decode: async () => px(4, 8) });
    const ended = vi.fn();
    src.onEnded!(ended);
    const seen: number[] = [];
    for await (const f of src.frames()) {
      seen.push(f.index);
      if (f.index === 1) src.stop();
    }
    expect(seen).toEqual([0, 1]);
    expect(port.stopped).toBe(1);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledWith('stopped');
    src.stop();
    expect(port.stopped).toBe(1);
  });

  it('다리 오류는 error로 끝나고, 깨진 그림은 건너뛴다', async () => {
    const { port } = fakePort([frame(1, 0), frame(2, 300), 'throw']);
    let n = 0;
    const src = androidFrameSource(port, {
      decode: async () => {
        if (n++ === 0) throw new Error('bad jpeg');
        return px(4, 8);
      },
    });
    const ended = vi.fn();
    src.onEnded!(ended);
    const out = [];
    for await (const f of src.frames()) out.push(f.at);
    expect(out).toEqual([300]);
    expect(ended).toHaveBeenCalledWith('error');
  });
});

describe('폰 화면 프로필 틀', () => {
  it('형식이 맞고, 폰 해상도마다 가장 가까운 비율 프로필을 고른다', () => {
    const all = [...loadScreenProfiles(), ...loadPhoneProfiles()];
    const pick = (w: number, h: number) => selectProfile(all, w, h)?.id ?? null;
    expect(loadPhoneProfiles().map((p) => p.id)).toEqual([
      'phone-18x9',
      'phone-20x9',
      'phone-21x9',
    ]);
    expect(pick(1080, 1920)).toBe('portrait-9x16');
    expect(pick(1080, 2160)).toBe('phone-18x9');
    expect(pick(1080, 2340)).toBe('portrait-tall');
    expect(pick(1080, 2400)).toBe('phone-20x9');
    expect(pick(1080, 2520)).toBe('phone-21x9');
    // 축소 프레임(720폭)도 비율이 같으면 같은 프로필
    expect(pick(720, 1600)).toBe('phone-20x9');
    for (const p of loadPhoneProfiles())
      expect(p.screens.map((s) => s.kind)).toEqual(
        loadScreenProfiles()
          .find((x) => x.id === 'portrait-tall')!
          .screens.map((s) => s.kind),
      );
  });
});
