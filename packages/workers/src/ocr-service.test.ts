import { describe, expect, it, vi } from 'vitest';

vi.mock('tesseract.js', () => ({ createWorker: vi.fn() }));

const { ocrEngine, setOcrProvider, settling } = await import('./ocr-service.ts');

describe('ocrEngine 공급자(앱 주입, T19)', () => {
  it('공급자가 있으면 그 엔진, 없으면 기본(tesseract) 엔진을 재사용한다', () => {
    const native = { recognize: vi.fn(), dispose: vi.fn() };
    const base = ocrEngine('assets');
    expect(ocrEngine('assets')).toBe(base);
    setOcrProvider(() => native);
    expect(ocrEngine('assets')).toBe(native);
    setOcrProvider(null);
    expect(ocrEngine('assets')).toBe(base);
  });
});

describe('settling', () => {
  it('학습 데이터를 못 받아 끝나지 않는 createWorker를 실패로 끝낸다', async () => {
    const create = settling((_l, _o, options) => {
      (options.errorHandler as (e: unknown) => void)('404');
      return new Promise(() => undefined);
    });
    await expect(create('kor+eng', 1, {})).rejects.toThrow('404');
  });
  it('성공은 그대로 넘긴다', async () => {
    const worker = {} as never;
    await expect(settling(async () => worker)('kor', 1, {})).resolves.toBe(worker);
  });
});
