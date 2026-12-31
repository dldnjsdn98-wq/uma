import { describe, expect, it } from 'vitest';
import { railTicks } from './rail-ticks.ts';

const meters = (length: number, width: number, endTick = true) =>
  railTicks({
    length,
    start: 0,
    step: 200,
    endTick,
    format: (v) => `${v}m`,
    width,
    minLabelSpacing: 56,
  });

describe('railTicks', () => {
  it('어느 거리와 폭에서도 글자가 겹치지 않고 끝 글자가 남는다(D118·D120)', () => {
    /** 실제 화면에서 잰 글자 폭(숫자 6.7px, m 9.6px)보다 조금 넉넉히 */
    const half = (label: string) => ((label.length - 1) * 7 + 10) / 2;
    const bad: string[] = [];
    let checked = 0;
    for (let length = 1000; length <= 3600; length += 50)
      for (let width = 80; width <= 1200; width += 10) {
        const shown = meters(length, width).filter((t) => t.shown);
        const overlap = shown.some((t, i) => {
          const prev = shown[i - 1];
          return prev && t.x - half(t.label) <= prev.x + half(prev.label);
        });
        if (overlap || shown.at(-1)?.label !== `${length}m`)
          bad.push(`${length}m, ${width}px: ${shown.map((t) => t.label).join(' ')}`);
        checked++;
      }
    expect(bad).toEqual([]);
    expect(checked).toBe(53 * 113);
  });

  it('글자를 뺀 눈금도 자리는 남는다', () => {
    const ticks = meters(2000, 370);
    expect(ticks).toHaveLength(11);
    expect(ticks.find((t) => t.at === 1800)).toMatchObject({ label: '1800m', shown: false });
  });

  it('endTick을 끄면 간격에 맞는 눈금만 둔다', () => {
    expect(meters(2500, 1136, false).at(-1)?.at).toBe(2400);
    expect(meters(2500, 1136).at(-1)?.at).toBe(2500);
  });
});
