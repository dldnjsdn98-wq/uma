import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getTheme } from '@uma/ui';

/** 게임 위의 네이티브 창(버블, 한 줄, 닫기 자리)은 CSS 토큰을 읽지 못한다. 옮겨 적은 값이 turf 테마와 같은지 본다(T30) */
const RES = '../android/app/src/main/res/';
const bytes = (p: string) => readFileSync(new URL(p, import.meta.url));
const values = (dir: string) =>
  new Map(
    [
      ...bytes(`${RES}${dir}/look.xml`)
        .toString()
        .matchAll(/<(?:color|dimen) name="look_(\w+)">([^<]+)</g),
    ].map((m) => [m[1]!, m[2]!.toLowerCase()]),
  );
const day = values('values');
const night = new Map([...day, ...values('values-night')]);
const turf = getTheme('turf');

/** 토큰(#rrggbb, rgb(r g b / a)) → 안드로이드의 #rrggbb, #aarrggbb */
function android(token: string): string {
  const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(token);
  if (!m) return token;
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${hex(+m[4]! * 255)}${[1, 2, 3].map((i) => hex(+m[i]!)).join('')}`;
}

type Paint = { rgb: number[]; a: number };
const paint = (hex: string): Paint => {
  const n = hex
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16));
  return n.length === 4 ? { rgb: n.slice(1), a: n[0]! / 255 } : { rgb: n, a: 1 };
};
const over = (top: Paint, under: number[]) =>
  top.rgb.map((c, i) => c * top.a + under[i]! * (1 - top.a));
const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe('게임 위 창의 모양', () => {
  it('turf 토큰과 같다', () => {
    for (const [mode, look] of [
      ['light', day],
      ['dark', night],
    ] as const) {
      const t = turf[mode];
      const color = (name: string) => look.get(name);
      expect({
        glass: color('glass'),
        glass_line: color('glass_line'),
        text: color('text'),
        text_muted: color('text_muted'),
        line_strong: color('line_strong'),
        alert: color('alert'),
        on_alert: color('on_alert'),
        bubble_ring: color('bubble_ring'),
      }).toEqual({
        glass: android(t['glass-solid']),
        glass_line: android(t['glass-line']),
        text: t.text,
        text_muted: t['text-on-glass-muted'],
        line_strong: t['line-strong'],
        alert: t['danger-face'],
        on_alert: t['on-danger'],
        bubble_ring: t['accent-surface'],
      });
    }
    expect(day.get('bubble_top')).toBe(turf.dark.surface);
    expect(day.get('bubble')).toBe(turf.dark.bg);
    expect(day.get('bubble_line')).toBe(android(turf.dark['glass-line']));
    const px = (v: string) => v.replace('px', 'dp');
    expect(day.get('glass_radius')).toBe(px(turf.scale['radius-glass']));
    expect(day.get('bubble_radius')).toBe(px(turf.scale['radius-lg']));
  });

  /**
   * 터치를 게임으로 보내는 창은 시스템 한도(0.8)보다 진할 수 없어 창 전체가 비친다(TouchOpacity). 글자와 면이 함께 옅어진
   * 뒤의 대비를 잰다
   */
  it.each([
    ['라이트', day],
    ['다크', night],
  ])('%s: 뒤가 희든 검든 한 줄의 글자가 4.5:1 이상이다', (_, look) => {
    for (const game of [
      [255, 255, 255],
      [0, 0, 0],
    ]) {
      const seen = (rgb: number[]) => over({ rgb, a: 0.8 }, game);
      const glass = over(paint(look.get('glass')!), game);
      for (const text of ['text', 'text_muted'])
        expect(ratio(seen(paint(look.get(text)!).rgb), seen(glass)), text).toBeGreaterThanOrEqual(
          4.5,
        );
    }
    expect(paint(look.get('glass')!).a).toBeGreaterThanOrEqual(0.94);
    expect(
      ratio(paint(look.get('on_alert')!).rgb, paint(look.get('alert')!).rgb),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('버블의 편자는 원본 그림 그대로이고 10KB 이하다', () => {
    const art = bytes(`${RES}drawable-nodpi/bubble_horseshoe.webp`);
    expect(art.equals(bytes('../../../docs/design/t30-art/horseshoe.webp'))).toBe(true);
    expect(art.length).toBeLessThanOrEqual(10 * 1024);
  });
});
