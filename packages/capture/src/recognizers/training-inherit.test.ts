import { describe, expect, it } from 'vitest';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { inheritReader, matchLines } from './training-inherit.ts';
import { hintLvOf } from './training-skills.ts';

const up = (name: string, n: number) => `「${name}」의 힌트 Lv이 ${n} 올랐다`;
/** 앞에서 본 줄 뒤에 이어진 새 줄 */
const newLines = (before: string[], now: string[]) => {
  const found = matchLines(before, now);
  return now.filter((_, i) => found[i]! < 0);
};

describe('인자 계승의 결과 창: 새 줄 고르기(D206)', () => {
  const [a, b, c, d] = [up('발판', 2), up('투쟁심', 1), up('페이스 업', 1), up('추입의 요령○', 3)];

  it('흘러 올라간 만큼 겹치는 줄을 빼고, 조금 다르게 읽힌 줄도 같은 줄로 본다', () => {
    expect(newLines([], [a])).toEqual([a]);
    expect(newLines([a], [a, b])).toEqual([b]);
    expect(newLines([a, b, c], [b, up('페이스 엄', 1), d])).toEqual([d]);
    expect(newLines([a, b, c], [a, b, c])).toEqual([]);
  });

  it('같은 문구가 정말 두 번 나오면 두 번이다', () => {
    expect(newLines([a, b], [a, b, b])).toEqual([b]);
    expect(newLines([a, b], [b, b])).toEqual([b]);
  });

  it('겹치는 줄이 없으면 이미 본 줄만 뺀다. 오른 값이 다르면 다른 줄이다', () => {
    expect(newLines([a, b], [c, d])).toEqual([c, d]);
    expect(newLines([a, b, c], [d, a])).toEqual([d]);
    expect(newLines([a], [up('발판', 1)])).toEqual([up('발판', 1)]);
    expect(newLines(['지능 상한이 4 올랐다'], ['지능이(가) 17 올랐다'])).toHaveLength(1);
  });
});

describe('이름이 비슷한 다른 힌트(D229)', () => {
  it('한 글자만 다른 스킬을 같은 줄로 보지 않는다', () => {
    const [kyoto, tokyo, hanshin] = [
      up('교토 경기장○', 1),
      up('도쿄 경기장○', 1),
      up('한신 경기장○', 1),
    ];
    expect(newLines([kyoto, tokyo], [tokyo, hanshin])).toEqual([hanshin]);
    expect(newLines([kyoto], [tokyo])).toEqual([tokyo]);
    const [line, corner] = [up('선행 직선○', 1), up('선행 코너○', 1)];
    expect(newLines([line], [line, corner])).toEqual([corner]);
    expect(newLines([line], [corner])).toEqual([corner]);
    const [body, wit] = [up('레이스의 진수·체', 1), up('레이스의 진수·지', 1)];
    expect(newLines([kyoto, body], [body, wit])).toEqual([wit]);
  });
});

describe('오른 값을 한 번은 못 읽은 줄(D236)', () => {
  const [known, unknown] = [up('발판', 3), '「발판」의 힌트 Lv이 올랐다'];
  it('이름이 똑같으면 어느 쪽을 먼저 읽었어도 같은 줄이다', () => {
    expect(newLines([known], [unknown])).toEqual([]);
    expect(newLines([unknown], [known])).toEqual([]);
    // Lv이 숫자로 읽혀도 오른 값이 아니다
    expect(newLines([known], ['「발판」의 힌트 ㄴ0이 올랐다'])).toEqual([]);
  });
  it('이름이 다르면 오른 값을 몰라도 다른 줄이다', () => {
    expect(newLines([up('교토 경기장○', 1)], ['「도쿄 경기장○」의 힌트 Lv이 올랐다'])).toHaveLength(
      1,
    );
  });
});

describe('처음에 흐리게 읽힌 줄(D321)', () => {
  const [w, h] = [495, 93];
  /** 줄마다 주황·갈색 글자가 있는 결과 창. seed로 글자 자리가 달라진다 */
  const windowOf = (rows: number, seed: number) => {
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let n = 0; n < rows; n++)
      for (let y = 6 + n * 30; y < 24 + n * 30; y++)
        for (let x = 40; x < 400; x++)
          if ((x >> 3) % 2 === 0 && (x + seed * 40) % 120 < 80)
            data.set([255, 110, 50, 255], (y * w + x) * 4);
    return { width: w, height: h, data };
  };
  /** 화면마다 줄들을 읽힌 그대로 준다. 낸 힌트의 key와 글자 */
  const read = async (screens: string[][], seen: string[] = []) => {
    const r = inheritReader();
    const out: string[] = [];
    let queue: string[] = [];
    let img = windowOf(0, 0);
    const ctx = {
      analyzer: { crop: async () => img },
      ocr: { recognize: async () => ({ text: queue.shift() ?? '', lines: [] }) },
      signal: new AbortController().signal,
      options: {},
    } as unknown as RecognizerContext;
    for (const [i, rows] of screens.entries()) {
      queue = [...rows];
      img = windowOf(rows.length, i);
      const frame = {
        index: i,
        at: i * 500,
        kindChanged: i === 0,
        info: { id: i, kind: 'other', area: { x: 0, y: 0, width: 562.5, height: 1000 } },
      } as unknown as AnalyzedFrame;
      for (const e of await r.read(frame, ctx, new Set(seen)))
        if (e.type === 'training-hint') out.push(`${e.key} ${e.text}`);
      expect(queue).toEqual([]);
    }
    return {
      out,
      left: r.leave({ area: { x: 0, y: 0, width: 562.5, height: 1000 }, width: 0, height: 0 }),
    };
  };
  const [a, b, c] = [up('발판', 2), up('추입의 요령○', 1), up('투쟁심', 1)];
  const blurred = '「추입의 요령○」의 힌트 ㄴ0이 1 올탔다';

  it('다음 화면에서 힌트로 읽히면 그때 한 번 낸다', async () => {
    const { out, left } = await read([
      [a, blurred],
      [a, b],
      [a, b, c],
    ]);
    expect(out).toEqual([`inherit1:1 ${a}`, `inherit1:2 ${b}`, `inherit1:3 ${c}`]);
    expect(left).toEqual([a, b, c]);
  });

  it('바로 앞 이벤트에서 이미 낸 힌트면 내지 않는다', async () => {
    const { out } = await read(
      [
        [a, blurred],
        [a, b],
      ],
      [b],
    );
    expect(out).toEqual([`inherit1:1 ${a}`]);
    expect(
      (
        await read(
          [
            [a, b],
            [b, c],
          ],
          [b],
        )
      ).out,
    ).toEqual([`inherit1:1 ${a}`, `inherit1:2 ${c}`]);
  });
});

describe('힌트 Lv 글자(D207)', () => {
  it('맨 끝의 숫자만 단계로 보고, 최대는 5다', () => {
    expect(hintLvOf(null)).toBe(0);
    expect(hintLvOf('힌트 Lv 3')).toBe(3);
    expect(hintLvOf('힌트 [41')).toBe(1);
    expect(hintLvOf('힌트 Lv 최대')).toBe(5);
    expect(hintLvOf('힌트 Lv 1대')).toBe(5);
  });
  it('끝이 숫자가 아니거나 없는 단계면 모름이다', () => {
    expect(hintLvOf('힌트 Lv 1다')).toBeNull();
    expect(hintLvOf('힌트 Lv')).toBeNull();
    expect(hintLvOf('힌트 Lv 9')).toBeNull();
  });
});
