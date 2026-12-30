import { describe, expect, it } from 'vitest';
import { turf } from './themes/turf.ts';
import { racecourse } from './themes/racecourse.ts';
import type { ColorToken } from './names.ts';

/** 대비(docs/05 5.2): 글자 4.5:1, 큰 글자·게이지·뜻이 있는 테두리 3:1. 유리는 뒤가 흰색·검은색일 때를 모두 본다 */
type Rgb = [number, number, number];
interface Paint {
  rgb: Rgb;
  alpha: number;
}

/** 토큰 값에 쓰는 표기만 읽는다: #rrggbb, rgb(r g b / a) */
function parse(value: string): Paint {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex)
    return {
      rgb: [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16)) as Rgb,
      alpha: 1,
    };
  const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(value);
  if (rgb) return { rgb: [+rgb[1]!, +rgb[2]!, +rgb[3]!], alpha: rgb[4] ? +rgb[4] : 1 };
  throw new Error(`읽을 수 없는 색: ${value}`);
}

const over = (top: Paint, under: Rgb): Rgb =>
  top.rgb.map((c, i) => c * top.alpha + under[i]! * (1 - top.alpha)) as Rgb;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const TEXT = 4.5;
const SHAPE = 3;
type Pair = [front: ColorToken, back: ColorToken, min: number];

const FLAT: ColorToken[] = ['bg', 'surface', 'surface-hover'];
const pairs: Pair[] = [
  ...FLAT.flatMap((back): Pair[] => [
    ['text', back, TEXT],
    ['text-muted', back, TEXT],
    ['text-subtle', back, TEXT],
    ['accent-strong', back, TEXT],
    ['ok', back, TEXT],
    ['warn', back, TEXT],
    ['danger', back, TEXT],
    ['accent', back, SHAPE],
    ['line-strong', back, SHAPE],
    ['focus', back, SHAPE],
  ]),
  ['ok', 'ok-soft', TEXT],
  ['warn', 'warn-soft', TEXT],
  ['danger', 'danger-soft', TEXT],
  ['accent-strong', 'accent-soft', TEXT],
  ['text', 'accent-soft', TEXT],
  ['on-primary', 'primary', TEXT],
  ['on-primary', 'primary-hover', TEXT],
  ['on-danger', 'danger-face', TEXT],
  ['on-inverse', 'inverse', TEXT],
  ['text', 'key', TEXT],
  ['on-accent-surface', 'accent-surface', TEXT],
  ['on-accent-surface-muted', 'accent-surface', TEXT],
  ['text-muted', 'groove', TEXT],
  ['text', 'field', TEXT],
  ['text-subtle', 'field', TEXT],
  ['line-strong', 'field', SHAPE],
  ['gauge', 'gauge-track', SHAPE],
  ['check', 'surface', SHAPE],
  ['on-check', 'check', SHAPE],
  ['on-tray', 'tray', TEXT],
  ['type-speed', 'type-speed-soft', TEXT],
  ['type-stamina', 'type-stamina-soft', TEXT],
  ['type-power', 'type-power-soft', TEXT],
  ['type-guts', 'type-guts-soft', TEXT],
  ['type-wit', 'type-wit-soft', TEXT],
  ['type-friend', 'type-friend-soft', TEXT],
];
/** 유리 위에 바로 놓이는 것 */
const ON_GLASS: [ColorToken, number][] = [
  ['text', TEXT],
  ['text-on-glass-muted', TEXT],
  ['text-on-glass-subtle', TEXT],
  ['accent-strong', TEXT],
  ['ok', TEXT],
  ['warn', TEXT],
  ['danger', TEXT],
  ['accent', SHAPE],
];
const BEHIND: Record<string, Rgb> = { 흰색: [255, 255, 255], 검은색: [0, 0, 0] };

describe.each(['light', 'dark'] as const)('turf %s 대비', (mode) => {
  const t = turf[mode];
  const paint = (k: ColorToken) => parse(t[k]);

  it.each(pairs)('%s / %s 는 %s:1 이상', (front, back, min) => {
    const under = paint(back).rgb;
    expect(ratio(over(paint(front), under), under)).toBeGreaterThanOrEqual(min);
  });

  describe.each(['glass', 'glass-solid', 'toast', 'toast-solid'] as const)('%s', (glass) => {
    it.each(Object.entries(BEHIND))('뒤가 %s이어도 읽힌다', (_, behind) => {
      const under = over(paint(glass), behind);
      const low = ON_GLASS.map(([k, min]) => ({ k, min, got: ratio(paint(k).rgb, under) })).filter(
        (r) => r.got < r.min,
      );
      expect(low).toEqual([]);
      expect(ratio(paint('on-toast').rgb, under)).toBeGreaterThanOrEqual(TEXT);
      expect(ratio(paint('toast-icon').rgb, under)).toBeGreaterThanOrEqual(SHAPE);
    });
  });

  it('흐림이 없을 때의 유리는 94% 이상 불투명하다', () => {
    expect(paint('glass-solid').alpha).toBeGreaterThanOrEqual(0.94);
    expect(paint('toast-solid').alpha).toBeGreaterThanOrEqual(0.94);
  });

  it('주요 버튼은 글자가 읽히고, 면이나 테두리 가운데 하나가 패널과 3:1 이상이다', () => {
    const stops = t['primary-face'].match(/#[0-9a-f]{6}/g)!;
    expect(stops.length).toBeGreaterThan(0);
    for (const s of stops)
      expect(ratio(paint('on-primary').rgb, parse(s).rgb)).toBeGreaterThanOrEqual(TEXT);
    const edges = [...stops, t['primary-line']].filter((v) => v !== 'transparent');
    for (const back of ['surface', 'bg'] as const)
      expect(
        Math.max(...edges.map((v) => ratio(parse(v).rgb, paint(back).rgb))),
      ).toBeGreaterThanOrEqual(SHAPE);
  });
});

describe('racecourse에는 재질이 없다(지금 모습 그대로)', () => {
  it('턱·흐림·홈이 0이고 유리는 불투명한 면이다', () => {
    expect(racecourse.scale['key-depth']).toBe('0px');
    expect(racecourse.scale['glass-filter']).toBe('none');
    for (const mode of ['light', 'dark'] as const) {
      const t = racecourse[mode];
      expect(t.glass).toBe(t.surface);
      expect(t['glass-solid']).toBe(t.surface);
      expect(t['shadow-groove']).toBe('none');
    }
  });
});
