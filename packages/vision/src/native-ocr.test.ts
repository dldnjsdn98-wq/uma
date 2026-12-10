import { describe, expect, it, vi } from 'vitest';
import { createNativeOcr, type NativeOcrPort } from './native-ocr.ts';
import { AbortError } from './orb.ts';

const port = (lines: Awaited<ReturnType<NativeOcrPort['recognize']>>['lines']) => {
  const recognize = vi.fn<NativeOcrPort['recognize']>(async () => ({ lines }));
  return { recognize };
};

describe('createNativeOcr', () => {
  it('줄을 위→아래로 정렬하고 신뢰도를 0~100으로 바꾼다', async () => {
    const p = port([
      { text: ' 스피드 ', confidence: 0.912, bbox: { x0: 0, y0: 40, x1: 50, y1: 60 } },
      { text: '', confidence: 0.5, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } },
      { text: '근성', bbox: { x0: 0, y0: 10, x1: 50, y1: 30 } },
    ]);
    const r = await createNativeOcr(p).recognize(new Uint8Array([1, 2, 3]));
    expect(r.lines.map((l) => [l.text, l.confidence])).toEqual([
      ['근성', -1],
      ['스피드', 91.2],
    ]);
    expect(r.text).toBe('근성\n스피드');
  });

  it('RGBA는 BMP로 감싸 넘기고 rect를 그대로 전달한다', async () => {
    const p = port([]);
    const img = { width: 2, height: 1, data: new Uint8ClampedArray(8).fill(255) };
    await createNativeOcr(p).recognize(img, { rect: { x: 0, y: 0, width: 1, height: 1 } });
    const req = p.recognize.mock.calls[0]![0];
    expect([req.bytes[0], req.bytes[1]]).toEqual([0x42, 0x4d]); // 'BM'
    expect(req.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('취소된 요청은 다리를 부르지 않는다', async () => {
    const p = port([]);
    const ac = new AbortController();
    ac.abort();
    await expect(
      createNativeOcr(p).recognize(new Uint8Array([1]), { signal: ac.signal }),
    ).rejects.toBeInstanceOf(AbortError);
    expect(p.recognize).not.toHaveBeenCalled();
  });

  it('요청을 차례로 처리하고 실패해도 다음 요청은 진행한다', async () => {
    const order: string[] = [];
    let n = 0;
    const engine = createNativeOcr({
      async recognize() {
        const i = n++;
        order.push(`start${i}`);
        await new Promise((r) => setTimeout(r, 5));
        order.push(`end${i}`);
        if (i === 0) throw new Error('mlkit');
        return { lines: [] };
      },
    });
    const a = engine.recognize(new Uint8Array([1]));
    const b = engine.recognize(new Uint8Array([2]));
    await expect(a).rejects.toThrow('mlkit');
    await expect(b).resolves.toEqual({ text: '', lines: [] });
    expect(order).toEqual(['start0', 'end0', 'start1', 'end1']);
  });

  it('지원하지 않는 입력은 거부한다', async () => {
    await expect(createNativeOcr(port([])).recognize({ foo: 1 })).rejects.toThrow(TypeError);
  });
});
