import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  /** 만든 것과 끝낸 것을 세는 가짜 브라우저 Worker */
  class FakeWorker {
    static made: FakeWorker[] = [];
    alive = true;
    constructor(readonly url: string) {
      FakeWorker.made.push(this);
    }
    terminate() {
      this.alive = false;
    }
  }
  const alive = () => FakeWorker.made.filter((w) => w.alive).length;
  beforeEach(() => {
    FakeWorker.made = [];
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => vi.unstubAllGlobals());

  /** tesseract.js처럼 부르는 즉시 Worker를 만들고, 준비에 실패하면 errorHandler만 부른다 */
  const stuck = settling((_l, _o, options) => {
    new Worker(String(options.workerPath));
    (options.errorHandler as (e: unknown) => void)('404');
    return new Promise(() => undefined);
  });

  it('학습 데이터를 못 받아 끝나지 않는 createWorker를 실패로 끝내고, 만든 Worker도 끝낸다', async () => {
    for (let i = 0; i < 3; i++)
      await expect(stuck('kor+eng', 1, { workerPath: 'w.js' })).rejects.toThrow('404');
    expect(FakeWorker.made).toHaveLength(3);
    expect(FakeWorker.made[0]!.url).toBe('w.js');
    expect(alive()).toBe(0);
    // 전역 Worker는 그대로 돌려놓는다
    expect(globalThis.Worker).toBe(FakeWorker);
  });

  it('엔진 파일을 못 받아 이유 없이 실패해도 Error로 알린다', async () => {
    const create = settling(async () => {
      new Worker('w.js');
      throw undefined;
    });
    await expect(create('kor', 1, {})).rejects.toBeInstanceOf(Error);
    expect(alive()).toBe(0);
  });

  it('성공은 그대로 넘기고, 그 뒤 인식 오류로 Worker를 끝내지 않는다', async () => {
    const worker = {} as never;
    let onError: (e: unknown) => void = () => undefined;
    const create = settling(async (_l, _o, options) => {
      new Worker('w.js');
      onError = options.errorHandler as typeof onError;
      return worker;
    });
    await expect(create('kor', 1, {})).resolves.toBe(worker);
    onError('recognize failed');
    expect(alive()).toBe(1);
  });
});
