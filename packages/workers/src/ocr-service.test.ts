import { describe, expect, it, vi } from 'vitest';

vi.mock('tesseract.js', () => ({ createWorker: vi.fn() }));

const { ocrEngine, setOcrProvider } = await import('./ocr-service.ts');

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
