import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { groupByPosition } from './group.ts';
import { cropRect, cropRgba, resampleRegion, resizeRgba, toGray } from './image.ts';
import {
  createTesseractOcr,
  encodeBmp,
  OcrResetError,
  toResult,
  type TesseractWorkerLike,
} from './ocr.ts';
import { AbortError } from './orb.ts';
import { findColorBand } from './screen.ts';
import {
  barFill,
  binarizeWhitish,
  findLightBands,
  inkOnGreenBand,
  measureBar,
  resultInk,
} from './text.ts';

describe('groupByPosition', () => {
  it('inlier 순으로 대표를 정하고 35px 미만은 대안으로 묶는다', () => {
    const g = groupByPosition(
      [
        { id: 'a', count: 10, ratio: 0.5, x: 100, y: 100 },
        { id: 'b', count: 30, ratio: 0.6, x: 110, y: 110 },
        { id: 'c', count: 20, ratio: 0.6, x: 300, y: 100 },
        { id: 'd', count: 9, ratio: 0.6, x: 134, y: 100 },
      ],
      35,
    );
    expect(g.map((x) => x.hits.map((h) => h.id))).toEqual([['b', 'a', 'd'], ['c']]);
    expect([g[0]!.x, g[0]!.y]).toEqual([110, 110]);
  });

  // 카드 하나(0~100px)를 두고 겨룬 두 의상: 진 쪽은 얼굴 근처만 맞아 중심이 35px보다 떨어진다(D92)
  const grid = (x0: number, y0: number, size: number) =>
    Array.from({ length: 25 }, (_, i) => [
      x0 + ((i % 5) * size) / 4,
      y0 + (Math.floor(i / 5) * size) / 4,
    ]).flat();
  const placed = (id: string, count: number, points: number[]) => {
    const mean = (k: number) =>
      points.filter((_, i) => i % 2 === k).reduce((a, b) => a + b, 0) / (points.length / 2);
    return { id, count, ratio: 0.5, x: mean(0), y: mean(1), points };
  };

  it('같은 카드에서 진 의상은 중심이 멀어도 대안으로 묶고, 특징점은 결과에 남기지 않는다', () => {
    const g = groupByPosition(
      [placed('lost', 10, grid(65, 5, 25)), placed('won', 40, grid(0, 0, 100))],
      35,
    );
    expect(g.map((x) => x.hits.map((h) => h.id))).toEqual([['won', 'lost']]);
    expect(g[0]!.hits.some((h) => 'points' in h)).toBe(false);
  });

  it('특징점이 적은 대표도 튄 점 하나로 옆 카드를 삼키지 않는다', () => {
    const few = [0, 0, 100, 0, 0, 100, 100, 100, 50, 50, 20, 60, 70, 30, 40, 80, 60, 10, 400, 110];
    const g = groupByPosition([placed('won', 10, few), placed('next', 9, grid(200, 0, 100))], 35);
    expect(g.map((x) => x.hits.map((h) => h.id))).toEqual([['won'], ['next']]);
  });

  it('조금만 걸친 옆 카드와, 이긴 쪽의 튄 특징점 하나가 닿은 카드는 따로 둔다', () => {
    const g = groupByPosition(
      [
        placed('won', 40, [...grid(0, 0, 100), 400, 100]),
        placed('next', 30, grid(90, 0, 100)),
        placed('far', 20, grid(250, 0, 100)),
      ],
      35,
    );
    expect(g.map((x) => x.hits.map((h) => h.id))).toEqual([['won'], ['next'], ['far']]);
  });
});

describe('image', () => {
  it('cropRect는 % 자르기를 반올림한다', () => {
    expect(cropRect(1080, 2340, { top: 10, bottom: 20, left: 5, right: 5 })).toEqual({
      x: 54,
      y: 234,
      width: 972,
      height: 1638,
    });
  });
  it('cropRect는 이미지 밖으로 넘지 않는다(위 12.5%·아래 0%)', () => {
    const r = cropRect(1080, 2340, { top: 12.5, bottom: 0 });
    expect(r).toEqual({ x: 0, y: 293, width: 1080, height: 2047 });
    expect(r.y + r.height).toBe(2340);
    // 무작위 비율에서도 경계 안
    for (let i = 0; i < 200; i++) {
      const c = {
        top: (i * 7.3) % 45,
        bottom: (i * 3.7) % 45,
        left: (i * 1.9) % 30,
        right: (i * 2.3) % 30,
      };
      const q = cropRect(1080, 2340, c);
      expect(q.x + q.width).toBeLessThanOrEqual(1080);
      expect(q.y + q.height).toBeLessThanOrEqual(2340);
    }
  });
  it('toGray·crop·resize', () => {
    const img = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
      ]),
    };
    expect([...toGray(img).data]).toEqual([76, 150, 29, 255]);
    expect([...cropRgba(img, { x: 1, y: 1, width: 1, height: 1 }).data]).toEqual([
      255, 255, 255, 255,
    ]);
    expect(resizeRgba(img, 2, 2)).toBe(img);
    const small = resizeRgba(img, 1, 1);
    expect([...small.data]).toEqual([128, 128, 128, 255]);
  });
  it('같은 크기 리샘플은 정확히 복사한다', () => {
    const src = { width: 3, data: Uint8Array.from([1, 2, 3, 4, 5, 6]) };
    expect([...resampleRegion(src, 1, { x: 0, y: 0, width: 3, height: 2 }, 3, 2)]).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });
});

describe('OCR 어댑터', () => {
  const page = {
    text: 'b\na',
    blocks: [
      {
        paragraphs: [
          {
            lines: [
              { text: ' b ', confidence: 80, bbox: { x0: 0, y0: 20, x1: 5, y1: 30 } },
              { text: 'a', confidence: 90, bbox: { x0: 0, y0: 0, x1: 5, y1: 10 } },
            ],
          },
        ],
      },
    ],
  };
  function fake() {
    const calls: string[] = [];
    let created = 0;
    const createWorker = async (lang: string): Promise<TesseractWorkerLike> => {
      created++;
      calls.push(`create:${lang}`);
      return {
        setParameters: async (p) => calls.push(`psm:${p.tessedit_pageseg_mode}`),
        recognize: async (_img, opt) => {
          calls.push(`rec:${opt?.rectangle ? opt.rectangle.width : '-'}`);
          return { data: page };
        },
        terminate: async () => calls.push('terminate'),
      };
    };
    return { calls, createWorker, created: () => created };
  }

  it('줄을 y순으로 정리한다', () => {
    expect(toResult(page).lines.map((l) => l.text)).toEqual(['a', 'b']);
  });

  it('인스턴스를 재사용하고 PSM이 바뀔 때만 설정한다', async () => {
    const f = fake();
    const ocr = createTesseractOcr({ createWorker: f.createWorker });
    const img = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
    await ocr.recognize(img);
    await ocr.recognize(img, { rect: { x: 0, y: 0, width: 7, height: 3 } });
    await ocr.recognize(img, { psm: 7 });
    expect(f.created()).toBe(1);
    expect(f.calls).toEqual(['create:kor', 'psm:11', 'rec:-', 'rec:7', 'psm:7', 'rec:-']);
    await ocr.dispose();
    expect(f.calls.at(-1)).toBe('terminate');
  });

  it('취소하면 AbortError, 다음 요청은 새 인스턴스', async () => {
    const f = fake();
    const ocr = createTesseractOcr({ createWorker: f.createWorker });
    const ac = new AbortController();
    const p = ocr.recognize(new Uint8Array(1), { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toBeInstanceOf(AbortError);
    await ocr.recognize(new Uint8Array(1));
    expect(f.created()).toBe(2);
  });

  describe('한 인스턴스를 여럿이 함께 쓸 때', () => {
    const img = new Uint8Array(1);
    /** 인식을 손으로 끝내는 워커 */
    function manual() {
      const running: (() => void)[] = [];
      const count = { created: 0, terminated: 0, started: 0 };
      const createWorker = async (): Promise<TesseractWorkerLike> => {
        count.created++;
        return {
          setParameters: async () => undefined,
          recognize: () => {
            count.started++;
            return new Promise((resolve) => running.push(() => resolve({ data: page })));
          },
          terminate: async () => void count.terminated++,
        };
      };
      const tick = () => new Promise((r) => setTimeout(r, 0));
      return {
        ocr: createTesseractOcr({ createWorker }),
        count,
        tick,
        finish: async () => {
          running.shift()!();
          await tick();
        },
      };
    }

    it('읽는 중인 것을 취소해도 기다리던 다른 요청은 같은 인스턴스로 끝까지 읽는다', async () => {
      const { ocr, count, tick, finish } = manual();
      const ac = new AbortController();
      const a = ocr.recognize(img, { signal: ac.signal });
      const b = ocr.recognize(img);
      await tick();
      ac.abort();
      await expect(a).rejects.toBeInstanceOf(AbortError);
      await finish();
      await finish();
      expect((await b).lines).toHaveLength(2);
      expect(count).toEqual({ created: 1, terminated: 0, started: 2 });
    });

    it('기다리던 것을 취소하면 그것만 빠지고 읽지도 않는다', async () => {
      const { ocr, count, tick, finish } = manual();
      const ac = new AbortController();
      const a = ocr.recognize(img);
      const b = ocr.recognize(img, { signal: ac.signal });
      await tick();
      ac.abort();
      await expect(b).rejects.toBeInstanceOf(AbortError);
      await finish();
      expect((await a).lines).toHaveLength(2);
      expect(count).toEqual({ created: 1, terminated: 0, started: 1 });
    });

    it('인스턴스를 준비하는 동안 취소한 것은 준비가 끝나도 읽지 않는다', async () => {
      let ready: (w: TesseractWorkerLike) => void = () => undefined;
      let reads = 0;
      const ocr = createTesseractOcr({ createWorker: () => new Promise((r) => (ready = r)) });
      const ac = new AbortController();
      const a = ocr.recognize(img, { signal: ac.signal });
      const b = ocr.recognize(img);
      await new Promise((r) => setTimeout(r, 0));
      ac.abort();
      await expect(a).rejects.toBeInstanceOf(AbortError);
      ready({
        setParameters: async () => undefined,
        recognize: async () => {
          reads++;
          return { data: page };
        },
        terminate: async () => undefined,
      });
      await expect(b).resolves.toBeTruthy();
      expect(reads).toBe(1);
    });

    it('모두 취소하면 인스턴스를 끝내고 다음 요청은 새로 만든다', async () => {
      const { ocr, count, tick, finish } = manual();
      const acs = [new AbortController(), new AbortController()];
      const all = acs.map((ac) => ocr.recognize(img, { signal: ac.signal }));
      await tick();
      for (const ac of acs) ac.abort();
      for (const p of all) await expect(p).rejects.toBeInstanceOf(AbortError);
      await tick();
      expect(count).toEqual({ created: 1, terminated: 1, started: 1 });
      const next = ocr.recognize(img);
      await tick();
      expect(count.created).toBe(2);
      await finish(); // 끝낸 인스턴스의 것
      await finish();
      await expect(next).resolves.toBeTruthy();
    });

    describe('워커가 멈췄을 때', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });
      /** 앞의 stuck개 인스턴스는 응답하지 않는다 */
      function stalling(stuck: number) {
        const count = { created: 0, terminated: 0 };
        const createWorker = async (): Promise<TesseractWorkerLike> => {
          const hang = ++count.created <= stuck;
          return {
            setParameters: async () => undefined,
            recognize: () =>
              hang ? new Promise(() => undefined) : Promise.resolve({ data: page }),
            terminate: async () => void count.terminated++,
          };
        };
        return { ocr: createTesseractOcr({ createWorker }), count };
      }
      const cancelled = async (ocr: ReturnType<typeof createTesseractOcr>) => {
        const ac = new AbortController();
        const p = ocr.recognize(img, { signal: ac.signal });
        const caught = expect(p).rejects.toBeInstanceOf(AbortError);
        await vi.advanceTimersByTimeAsync(1);
        return { cancel: () => (ac.abort(), caught) };
      };

      it('취소하고 30초 동안 끝난 것이 없으면 인스턴스를 버리고, 기다리던 요청은 새 인스턴스에서 읽는다', async () => {
        const { ocr, count } = stalling(1);
        const a = await cancelled(ocr);
        const b = ocr.recognize(img);
        await a.cancel();
        await vi.advanceTimersByTimeAsync(29_900);
        expect(count).toEqual({ created: 1, terminated: 0 });
        await vi.advanceTimersByTimeAsync(200);
        expect((await b).lines).toHaveLength(2);
        expect(count).toEqual({ created: 2, terminated: 1 });
      });

      it('취소하지 않은 읽기가 멈췄어도, 뒤의 요청을 취소하면 둘 다 새 인스턴스에서 읽는다', async () => {
        const { ocr, count } = stalling(1);
        const stuck = ocr.recognize(img);
        const waiting = await cancelled(ocr);
        await waiting.cancel();
        await vi.advanceTimersByTimeAsync(30_100);
        await expect(stuck).resolves.toBeTruthy();
        expect(count).toEqual({ created: 2, terminated: 1 });
      });

      it('인스턴스 준비가 멈춘 경우도 풀린다', async () => {
        let created = 0;
        const ocr = createTesseractOcr({
          createWorker: () =>
            ++created === 1
              ? new Promise(() => undefined)
              : Promise.resolve({
                  setParameters: async () => undefined,
                  recognize: async () => ({ data: page }),
                  terminate: async () => undefined,
                }),
        });
        const a = await cancelled(ocr);
        const b = ocr.recognize(img);
        await a.cancel();
        await vi.advanceTimersByTimeAsync(30_100);
        await expect(b).resolves.toBeTruthy();
      });

      it('느려도 읽기가 이어지면 버리지 않는다', async () => {
        const count = { created: 0, terminated: 0 };
        const ocr = createTesseractOcr({
          createWorker: async () => {
            count.created++;
            return {
              setParameters: async () => undefined,
              recognize: () => new Promise((r) => setTimeout(() => r({ data: page }), 20_000)),
              terminate: async () => void count.terminated++,
            };
          },
        });
        const a = await cancelled(ocr);
        const rest = [ocr.recognize(img), ocr.recognize(img)];
        await a.cancel();
        await vi.advanceTimersByTimeAsync(61_000);
        for (const p of rest) await expect(p).resolves.toBeTruthy();
        expect(count).toEqual({ created: 1, terminated: 0 });
      });

      it('다시 읽는 것은 한 번뿐: 또 끊기면 OcrResetError', async () => {
        const { ocr, count } = stalling(2);
        const a = await cancelled(ocr);
        // 새 인스턴스에서는 c가 먼저 읽고(또 멈춤) b가 그 뒤에 기다린다
        const ac = new AbortController();
        const c = ocr.recognize(img, { signal: ac.signal });
        const b = ocr.recognize(img);
        const cCaught = expect(c).rejects.toBeInstanceOf(AbortError);
        const bCaught = expect(b).rejects.toBeInstanceOf(OcrResetError);
        await a.cancel();
        await vi.advanceTimersByTimeAsync(30_100);
        ac.abort();
        await cCaught;
        await vi.advanceTimersByTimeAsync(30_100);
        await bCaught;
        expect(count).toEqual({ created: 2, terminated: 2 });
      });

      it('기다리던 요청도 dispose하면 다시 읽지 않는다', async () => {
        const { ocr, count } = stalling(1);
        const a = await cancelled(ocr);
        const b = ocr.recognize(img);
        const caught = expect(b).rejects.toBeInstanceOf(OcrResetError);
        await a.cancel();
        void ocr.dispose();
        await caught;
        await vi.advanceTimersByTimeAsync(60_000);
        expect(count.created).toBe(1);
      });
    });

    it('dispose하면 읽는 중·기다리는 요청을 모두 OcrResetError로 끝낸다', async () => {
      const { ocr, count, tick } = manual();
      const all = [ocr.recognize(img), ocr.recognize(img)];
      await tick();
      void ocr.dispose();
      for (const p of all) await expect(p).rejects.toBeInstanceOf(OcrResetError);
      await tick();
      expect(count.terminated).toBe(1);
    });
  });

  describe('준비 실패(학습 데이터를 못 받음)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });
    const img = new Uint8Array(1);
    /** online이 false면 준비에 실패하는 createWorker */
    function flaky() {
      const state = { online: false, created: 0 };
      const createWorker = async (): Promise<TesseractWorkerLike> => {
        state.created++;
        if (!state.online) throw new Error('404');
        return {
          setParameters: async () => undefined,
          recognize: async () => ({ data: page }),
          terminate: async () => undefined,
        };
      };
      return { state, ocr: createTesseractOcr({ createWorker }) };
    }

    it('계속 실패해도 잠시 동안은 다시 만들지 않고, 지나면 다시 시도해 인식한다', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { state, ocr } = flaky();
      for (let i = 0; i < 5; i++) await expect(ocr.recognize(img)).rejects.toThrow('404');
      expect(state.created).toBe(1);
      // 다른 언어는 따로 센다
      await expect(ocr.recognize(img, { lang: 'eng' })).rejects.toThrow('404');
      expect(state.created).toBe(2);
      // 한 번 실패한 뒤에는 1초면 다시 시도한다: 네트워크가 돌아오면 앱을 다시 켜지 않아도 된다
      state.online = true;
      vi.advanceTimersByTime(1_000);
      expect((await ocr.recognize(img)).lines).toHaveLength(2);
      expect(state.created).toBe(3);
    });

    it('연달아 실패하면 쉬는 시간이 5초까지 늘고, 한 번 성공하면 처음으로 돌아간다', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { state, ocr } = flaky();
      const fails = () => expect(ocr.recognize(img)).rejects.toThrow('404');
      await fails();
      for (const [i, wait] of [1_000, 2_000, 4_000, 5_000, 5_000].entries()) {
        vi.advanceTimersByTime(wait - 1);
        await fails();
        expect(state.created).toBe(i + 1);
        vi.advanceTimersByTime(1);
        await fails();
        expect(state.created).toBe(i + 2);
      }
      state.online = true;
      vi.advanceTimersByTime(5_000);
      const ac = new AbortController();
      await ocr.recognize(img);
      // 인스턴스를 버리고(취소) 다시 만들다 실패하면 1초부터
      const cancelled = ocr.recognize(img, { signal: ac.signal });
      ac.abort();
      await expect(cancelled).rejects.toBeInstanceOf(AbortError);
      state.online = false;
      await fails();
      const before = state.created;
      vi.advanceTimersByTime(1_000);
      await fails();
      expect(state.created).toBe(before + 1);
    });

    it('dispose하면 기다리지 않고 다시 만든다', async () => {
      const { state, ocr } = flaky();
      await expect(ocr.recognize(img)).rejects.toThrow('404');
      await ocr.dispose();
      state.online = true;
      await expect(ocr.recognize(img)).resolves.toBeTruthy();
    });

    it('취소는 실패로 세지 않고, 취소한 준비가 뒤늦게 실패해도 새 인스턴스를 건드리지 않는다', async () => {
      const pending: { reject: (e: Error) => void }[] = [];
      let created = 0;
      const createWorker = (): Promise<TesseractWorkerLike> => {
        created++;
        if (created === 1) return new Promise((_, reject) => pending.push({ reject }));
        return Promise.resolve({
          setParameters: async () => undefined,
          recognize: async () => ({ data: page }),
          terminate: async () => undefined,
        });
      };
      const ocr = createTesseractOcr({ createWorker });
      const ac = new AbortController();
      const a = ocr.recognize(img, { signal: ac.signal });
      ac.abort();
      await expect(a).rejects.toBeInstanceOf(AbortError);
      await ocr.recognize(img);
      pending[0]!.reject(new Error('404'));
      await new Promise((r) => setTimeout(r, 0));
      await ocr.recognize(img);
      expect(created).toBe(2);
    });
  });

  it('encodeBmp: 24비트 BMP 헤더와 BGR 아래→위 순서', () => {
    const bmp = encodeBmp({
      width: 1,
      height: 2,
      data: new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]),
    });
    expect(String.fromCharCode(bmp[0]!, bmp[1]!)).toBe('BM');
    expect(bmp.length).toBe(54 + 4 * 2);
    expect([...bmp.subarray(54, 57)]).toEqual([60, 50, 40]);
    expect([...bmp.subarray(58, 61)]).toEqual([30, 20, 10]);
  });
});

describe('barFill', () => {
  /** 폭 10칸 막대: 칸마다 색을 준다 */
  const bar = (cols: [number, number, number][]) => {
    const w = cols.length;
    const h = 6;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) cols.forEach((c, x) => data.set([...c, 255], (y * w + x) * 4));
    return { width: w, height: h, data };
  };
  const BRIGHT: [number, number, number] = [250, 150, 30];
  it('밝고 채도 높은 칸만 채움으로 센다: 회색·어두운 갈색(줄어든 칸)은 빈 칸', () => {
    const gray: [number, number, number] = [116, 116, 116];
    const dimBrown: [number, number, number] = [162, 93, 19];
    expect(barFill(bar(Array(10).fill(BRIGHT)))).toBe(100);
    expect(barFill(bar([...Array(8).fill(BRIGHT), dimBrown, dimBrown]))).toBe(80);
    expect(barFill(bar([...Array(6).fill(BRIGHT), ...Array(4).fill(gray)]))).toBe(60);
    // 밝기 조건을 끄면 예전처럼 채도만 본다
    expect(barFill(bar([...Array(8).fill(BRIGHT), dimBrown, dimBrown]), 50, 0)).toBe(100);
  });
});

describe('findColorBand', () => {
  const img = (rows: [number, number, number][][]) => {
    const h = rows.length;
    const w = rows[0]!.length;
    const data = new Uint8ClampedArray(w * h * 4);
    rows.forEach((row, y) => row.forEach((c, x) => data.set([...c, 255], (y * w + x) * 4)));
    return { width: w, height: h, data };
  };
  const G: [number, number, number] = [121, 200, 11];
  const W: [number, number, number] = [250, 250, 250];
  it('띠 색 줄이 2줄 이상 이어지는 첫 구간의 윗줄(글자가 섞여도 60% 이상이면 띠)', () => {
    const rows = [
      [W, W, W, W, W],
      [G, W, W, W, W], // 한 칸뿐: 띠 아님
      [W, G, G, G, G],
      [G, G, W, G, G],
      [W, W, W, W, W],
    ];
    expect(findColorBand(img(rows), G)).toBe(2);
    expect(
      findColorBand(
        img([
          [W, W],
          [W, W],
        ]),
        G,
      ),
    ).toBeNull();
  });
});

describe('binarizeWhitish', () => {
  it('밝고 무채색에 가까운 픽셀만 잉크: 흰·크림색 글자는 검정, 연두 띠·주황 단추는 흰색', () => {
    const src = new Uint8ClampedArray(4 * 4);
    [
      [255, 255, 255],
      [255, 245, 205],
      [121, 200, 11],
      [250, 180, 30],
    ].forEach((c, i) => src.set([...c, 255], i * 4));
    // 목표 높이 1(확대 없음) + 여백 8
    const out = binarizeWhitish({ width: 4, height: 1, data: src }, 170, 60, 1);
    const at = (x: number) => out.data[(8 * out.width + 8 + x) * 4]!;
    expect([at(0), at(1), at(2), at(3)]).toEqual([0, 0, 255, 255]);
  });
});

describe('inkOnGreenBand', () => {
  /** 40×10: 왼쪽 끝 2칸 그림, 28칸까지 띠, 그 뒤는 흰 배경. 띠 가운데(x 10)에 흰 획과 반쯤 섞인 가장자리(x 11) */
  const banner = (band: [number, number, number]) => {
    const [width, height] = [40, 10];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const half = band.map((v) => (v + 255) / 2);
        const c = x < 2 || x >= 28 || x === 10 ? [255, 255, 255] : x === 11 ? half : band;
        data.set([...c, 255], (y * width + x) * 4);
      }
    return { width, height, data };
  };
  it('연두 띠: 글자는 검게, 가장자리는 회색으로 남기고 띠 앞 그림과 띠 밖 배경은 지운다', () => {
    const out = inkOnGreenBand(banner([121, 213, 28]), 10)!;
    const at = (x: number) => out.data[((8 + 5) * out.width + 8 + x) * 4]!;
    expect([at(0), at(5), at(10), at(20), at(35)]).toEqual([255, 255, 0, 255, 255]);
    expect(at(11)).toBeGreaterThan(80);
    expect(at(11)).toBeLessThan(255);
  });
  it('다른 색 띠는 다루지 않는다', () => {
    for (const c of [
      [247, 117, 164],
      [53, 156, 245],
      [250, 160, 40],
    ] as [number, number, number][])
      expect(inkOnGreenBand(banner(c), 10)).toBeNull();
  });
});

describe('resultInk', () => {
  /** 100×20 어두운 장면 위의 말풍선(x 10~89). 갈색 글자 x 20~29, value 색 글자 x 40~49(줄 8~11) */
  const window = (value: [number, number, number]) => {
    const [width, height] = [100, 20];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const text = y >= 8 && y < 12;
        let c = x >= 10 && x < 90 ? [250, 245, 245] : [30, 20, 25];
        if (text && x >= 20 && x < 30) c = [120, 70, 40];
        if (text && x >= 40 && x < 50) c = value;
        data.set([...c, 255], (y * width + x) * 4);
      }
    return { width, height, data };
  };
  it('주황 글자가 있으면 갈색 글자와 함께 검게 남기고 말풍선 밖은 지운다', () => {
    const out = resultInk(window([255, 110, 50]))!;
    const at = (x: number, y: number) => out.data[(y * out.width + x) * 4]!;
    expect([at(25, 10), at(45, 10)]).toEqual([0, 0]);
    expect([at(3, 10), at(60, 10), at(97, 10), at(3, 2)]).toEqual([255, 255, 255, 255]);
  });
  it('주황 글자가 없으면(대화 창) null', () => {
    expect(resultInk(window([120, 70, 40]))).toBeNull();
  });
});

describe('findLightBands', () => {
  const img = (rows: [number, number, number][]) => {
    const width = 40;
    const data = new Uint8ClampedArray(width * rows.length * 4);
    rows.forEach((c, y) => {
      for (let x = 0; x < width; x++) data.set([...c, 255], (y * width + x) * 4);
    });
    return { width, height: rows.length, data };
  };
  const dark: [number, number, number] = [60, 50, 70];
  const cream: [number, number, number] = [250, 246, 235];
  const green: [number, number, number] = [120, 220, 90];

  it('밝고 채도 낮은 띠만 찾고, 두 줄 이하 끊김은 잇는다', () => {
    const rows = [
      ...Array(5).fill(dark),
      ...Array(6).fill(cream),
      dark,
      dark,
      ...Array(4).fill(cream),
      ...Array(5).fill(dark),
      ...Array(8).fill(green),
      ...Array(3).fill(dark),
      ...Array(10).fill(cream),
    ];
    expect(findLightBands(img(rows))).toEqual([
      { y: 5, height: 12 },
      { y: 33, height: 10 },
    ]);
  });

  it('minHeight보다 낮은 띠는 버린다', () => {
    const rows = [...Array(3).fill(dark), ...Array(3).fill(cream), ...Array(3).fill(dark)];
    expect(findLightBands(img(rows))).toEqual([]);
    expect(findLightBands(img(rows), { minHeight: 2 })).toEqual([{ y: 3, height: 3 }]);
  });
});

describe('measureBar', () => {
  const COLORS: Record<string, [number, number, number]> = {
    white: [255, 255, 255],
    line: [70, 70, 70],
    fill: [40, 220, 60],
    empty: [115, 115, 115],
  };
  /** 색과 폭을 왼쪽부터 늘어놓은 27px 높이 띠 */
  const strip = (...parts: [keyof typeof COLORS, number][]) => {
    const row = parts.flatMap(([c, n]) => Array.from({ length: n }, () => COLORS[c]!));
    const data = new Uint8ClampedArray(row.length * 27 * 4).fill(255);
    for (let y = 0; y < 27; y++) row.forEach((rgb, x) => data.set(rgb, (y * row.length + x) * 4));
    return { width: row.length, height: 27, data };
  };
  const left: [keyof typeof COLORS, number][] = [
    ['white', 8],
    ['line', 3],
    ['white', 2],
  ];
  const right: [keyof typeof COLORS, number][] = [
    ['white', 2],
    ['line', 3],
    ['white', 6],
    ['fill', 20],
  ];

  it('막대가 길어져도 안쪽 끝까지 재고, 둥근 끝이 덮는 만큼을 더한다', () => {
    // 98/108: 안쪽 272px, 채움 253px(태블릿 실기기 치수)
    expect(measureBar(strip(...left, ['fill', 253], ['empty', 19], ...right))).toEqual({
      x: 13,
      width: 272,
      fill: 91,
    });
    expect(measureBar(strip(...left, ['fill', 205], ['empty', 46], ...right))!.fill).toBe(80);
    expect(measureBar(strip(...left, ['fill', 251], ...right))!.fill).toBe(100);
    expect(measureBar(strip(...left, ['empty', 251], ...right))!.fill).toBe(0);
  });

  it('끝이 보이지 않거나 테두리가 없으면 null', () => {
    expect(measureBar(strip(...left, ['fill', 200], ['empty', 60]))).toBeNull();
    expect(measureBar(strip(['white', 20], ['fill', 200], ['white', 40]))).toBeNull();
    expect(measureBar(strip(['empty', 300]))).toBeNull();
  });
});
