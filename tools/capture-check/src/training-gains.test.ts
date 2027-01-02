/**
 * 상한의 `+0`(D496), 야자수 옆의 추가 스킬 Pt와 튄 프레임(D497), 윗부분이 옅은 숫자(D498). 그 화면의 캡처는 저장소에 두지
 * 않으므로, 글자를 점으로 그려 기기에서 잰 색과 자리를 흉내 낸다. 글자 인식 엔진은 쓰지 않는다.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import {
  createFrameAnalyzer,
  normRect,
  readGains,
  type OcrEngine,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import { deviceFrames, HEIGHT, WIDTH } from './device-frames.ts';
import { ROOT } from './harness.ts';

/** 상승량 글꼴의 모양(폭/높이, 가로 10 × 세로 14칸의 잉크) */
const SHAPES: Record<string, [number, string]> = {
  '0': [
    0.669,
    '0038c98400028effd7600befffff725fff8afff29ff4009ff6dff0004ff8ffe0003ffcffc0002ffeffd0002ffdeff0003ff89ff3008ff65ffd57dfe20affffff60008beea500',
  ],
  '1': [
    0.455,
    '00004beddb0005effffd26affffffceffffffffc8ffcdfffec16304fffeb00003fffeb00003fffeb00004fffeb00003fffeb00003fffeb00003fffea00003fffea00003dedd8',
  ],
  '2': [
    0.668,
    '0167bc7420138dffe95229ffffffd34ffe98eff75ff7007ffb0272007ffa000004dff400019fff70005effb50004efd500001cfe3000005ffd8888848ffffffffa7eeedcefc8',
  ],
  '5': [
    0.695,
    '7deeeeeee38ffffffff37ffeddddd17ff51111108ff22330009ffbeffb509fffffffe36de8129ffb0000000efd0000000dfe7cd1003ffbaffd78eff61dffffffc00179dc9500',
  ],
  '6': [
    0.711,
    '0259ab8520259effeb622affffffb46ffc67beb39fe2000410dfa1786100ffcdfffd30ffffdbffc2fff3007ee6dfc0003ef99fe1003ef75ffa33bfd309ffffff81017beec610',
  ],
  '7': [
    0.753,
    '8dcddccdcaaffffffffc7eeeeffff7033339ff9000002dfb1000008ff3000003dfa0000006fe3000002bfe1000003ef80000006ff70000008ff3000000aff1000000aed00000',
  ],
  '9': [
    0.693,
    '024888830027bfffd7314dffffff918ffb67dfe4bfe1004ff9cfd0000ffcaff4005ffe5fff99ffff07ffffddfd0016850afb0130001ff84ee612bfe33dffffff60029cfdb600',
  ],
  '+': [
    1.018,
    '0005dd40000007ff60000007ff60000007ff50000007ff60008aadffdaa8effffffffeeffffffffebddeffeddb1118ff61100007ff40000007ff40000007ff40000005ee3000',
  ],
};
type Colour = readonly [number, number, number];
const EDGE: Colour = [128, 80, 0];
/** 줄의 윗부분(숫자만 있고 `+`는 없는 높이)과 아랫부분 색: 보통과, 줄어들며 옅어진 것(초록이 빨강보다 조금 세다) */
const NORMAL: readonly [Colour, Colour] = [
  [255, 208, 90],
  [240, 150, 70],
];
const PALE: readonly [Colour, Colour] = [
  [249, 251, 204],
  [255, 196, 84],
];

/** 안이 그림인 자리에 흰 테두리, 진한 테두리, 몸통을 차례로 칠한다 */
function stamp(
  img: RgbaImage,
  box: { x: number; y: number; width: number; height: number },
  inside: (u: number, v: number) => boolean,
  colour: (v: number) => Colour,
) {
  const at = (x: number, y: number) => {
    const [u, v] = [(x + 0.5 - box.x) / box.width, (y + 0.5 - box.y) / box.height];
    return u >= 0 && u < 1 && v >= 0 && v < 1 && inside(u, v);
  };
  const near = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if (at(x + dx, y + dy)) return true;
    return false;
  };
  const points: [number, number, Colour][] = [];
  for (let y = Math.floor(box.y) - 3; y < box.y + box.height + 3; y++)
    for (let x = Math.floor(box.x) - 3; x < box.x + box.width + 3; x++) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
      if (at(x, y)) points.push([x, y, colour((y + 0.5 - box.y) / box.height)]);
      else if (near(x, y, 1)) points.push([x, y, EDGE]);
      else if (near(x, y, 2) && img.data[(y * img.width + x) * 4 + 1]! > 125)
        points.push([x, y, [255, 255, 255]]);
    }
  for (const [x, y, c] of points) img.data.set(c, (y * img.width + x) * 4);
}

interface Style {
  colours?: readonly [Colour, Colour];
  /** 마지막 숫자를 이만큼(높이 대비) 가늘게 */
  thin?: number;
  /** 오른쪽에 야자수 아이콘을 붙인다 */
  palm?: boolean;
}
/** `+`와 숫자를 centre에 맞춰 그린다. bottom은 숫자의 아랫변, h는 숫자의 높이 */
function draw(
  img: RgbaImage,
  text: string,
  centre: number,
  bottom: number,
  h: number,
  { colours = NORMAL, thin, palm }: Style = {},
) {
  const pitch = 1.04 * h;
  const left = centre - (1.8 * h + (text.length - 2) * pitch) / 2;
  const glyph = (char: string, x: number, height: number, aspect?: number) => {
    const [a, hex] = SHAPES[char]!;
    const width = (aspect ?? a) * height;
    const cell = (c: number, r: number) =>
      parseInt(hex[Math.min(13, Math.max(0, r)) * 10 + Math.min(9, Math.max(0, c))]!, 16) / 15;
    stamp(
      img,
      { x: x - width / 2, y: bottom - height, width, height },
      (u, v) => {
        if (aspect) return true;
        const [c, r] = [u * 10 - 0.5, v * 14 - 0.5];
        const [c0, r0] = [Math.floor(c), Math.floor(r)];
        const [fc, fr] = [c - c0, r - r0];
        const top = cell(c0, r0) * (1 - fc) + cell(c0 + 1, r0) * fc;
        const low = cell(c0, r0 + 1) * (1 - fc) + cell(c0 + 1, r0 + 1) * fc;
        return top * (1 - fr) + low * fr >= 0.5;
      },
      (v) => colours[(1 - v) * height > 0.66 * h ? 0 : 1],
    );
  };
  glyph('+', left + 0.36 * h, 0.71 * h);
  const digits = [...text.slice(1)];
  digits.forEach((d, i) =>
    glyph(d, left + 1.45 * h + i * pitch, h, i === digits.length - 1 ? thin : undefined),
  );
  if (!palm) return;
  // 마지막 숫자 바로 옆의 줄기와 그 위의 잎
  const last = left + 1.45 * h + (digits.length - 1) * pitch;
  const part = (x: number, y: number, width: number, height: number, c: Colour) =>
    stamp(
      img,
      { x, y, width, height },
      () => true,
      () => c,
    );
  part(last + 0.55 * h, bottom - 0.72 * h, 0.34 * h, 0.68 * h, [240, 144, 80]);
  part(last + 0.5 * h, bottom - 1.2 * h, 0.9 * h, 0.3 * h, [128, 224, 32]);
}

const blank = (width: number, height: number, c: Colour = [150, 170, 190]): RgbaImage => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4).map((_, i) => (i % 4 === 3 ? 255 : c[i % 4]!)),
});
/** 숫자 높이 21px인 줄 하나를 읽는다 */
function readOne(text: string, style?: Style, shift = 0) {
  const img = blank(130, 52);
  draw(img, text, 60 + shift, 38 + shift, 21, style);
  return readGains(img, 20).map((g) => g.value);
}
const SHIFTS = [0, 0.25, 0.5, 0.75];

describe('상승량 숫자 읽기', () => {
  it.each(['+0', '+6', '+10', '+11', '+20', '+25', '+96'])('%s', (text) => {
    for (const s of SHIFTS) expect(readOne(text, {}, s), `${s}`).toEqual([Number(text)]);
  });

  it('상한의 +0은 0이고, 표시가 없으면 아무것도 내지 않는다(D496)', () => {
    expect(readOne('+0')).toEqual([0]);
    expect(readGains(blank(130, 52), 20)).toEqual([]);
  });

  it('0으로 시작하는 두 자리와, 숫자가 가려진 +는 0이 아니라 비운다', () => {
    expect(readOne('+05')).toEqual([null]);
    const img = blank(130, 52);
    draw(img, '+0', 60, 38, 21);
    for (let y = 0; y < 52; y++)
      for (let x = 58; x < 130; x++) img.data.set([40, 44, 42], (y * 130 + x) * 4);
    expect(readGains(img, 20).map((g) => g.value)).toEqual([null]);
  });

  it.each(['+20', '+21', '+25', '+26'])(
    '%s: 옆의 야자수를 자릿수로 붙이지 않는다(D497)',
    (text) => {
      for (const s of SHIFTS)
        expect(readOne(text, { palm: true }, s), `${s}`).toEqual([Number(text)]);
    },
  );

  it('뒷자리를 못 읽으면 비운다: +11이 +1이 되지 않는다(D497)', () => {
    for (const s of SHIFTS)
      expect([11, null], `${s}`).toContain(readOne('+11', { thin: 0.27 }, s)[0]);
  });

  it.each(['+6', '+5', '+16'])('%s: 윗부분이 옅어 끊겨도 읽는다(D498)', (text) => {
    for (const s of SHIFTS)
      expect(readOne(text, { colours: PALE }, s), `${s}`).toEqual([Number(text)]);
  });
});

const load = async (name: string) =>
  (await deviceFrames(path.join(ROOT, 'fixtures/capture/tablet', name), [[0, 0]]))[0]!;
/** 파워를 고른 화면과 [섬 특훈]을 고른 화면. 상승량 줄만 지우고 새로 그려 쓴다 */
const power = load('tablet_train_b_power.jpg');
const special = load('tablet_island148_17_special.jpg');
const analyzer = () =>
  createFrameAnalyzer({
    matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
    templates: async () => [],
  });
type Gains = Partial<Record<number, string>>;
/**
 * 파워 1711: 근성 `107`에서 1과 7을 옮겨 쓴다. 상한 1718까지 7 남는다(D507). 숫자는 폭 13px이고 x는 `power` 화면에서 쟀다
 */
function nearCap(img: RgbaImage, top: number, bottom: number) {
  const [one, seven] = [421, 448];
  const places = [
    [307, one],
    [320, seven],
    [334, one],
    [347, one],
  ] as const;
  for (const [to, from] of places)
    for (let y = Math.round(top); y < bottom; y++) {
      const s = (y * img.width + from) * 4;
      img.data.copyWithin((y * img.width + to) * 4, s, s + 13 * 4);
    }
}
/** 상한 1718을 1731로 고친다: 스태미나 상한 `1713`의 끝 두 자리를 바꿔 쓴다. 1711에서 20 남는다 */
function raiseCap(img: RgbaImage, top: number, bottom: number) {
  const from = new Uint8ClampedArray(img.data);
  for (const [to, x] of [
    [342, 250],
    [351, 241],
  ] as const)
    for (let y = Math.round(top); y < bottom; y++) {
      const s = (y * img.width + x) * 4;
      img.data.set(from.subarray(s, s + 9 * 4), (y * img.width + to) * 4);
    }
}
async function menu(
  main: Gains,
  extra: Gains = {},
  palm = false,
  screen = power,
  near: false | 1718 | 1731 = false,
) {
  const from = await screen;
  const img = { ...from, data: new Uint8ClampedArray(from.data) };
  const { layout, area } = await analyzer().ingest(from, { profiles: loadScreenProfiles() });
  const at = (k: string) => normRect(layout!.regions![k]!, area);
  const [s0, s1, pt] = [at('stat0'), at('stat1'), at('pt')];
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const centre = (i: number) => (i === 5 ? pt.x + pt.width / 2 : s0.x + (0.09 + i) * (s1.x - s0.x));
  for (let y = Math.round(s0.y - 0.145 * unit); y < s0.y - 0.012 * unit; y++)
    for (let x = 0; x < WIDTH; x++) img.data.set([150, 170, 190], (y * WIDTH + x) * 4);
  const row = (gains: Gains, bottom: number, h: number, style: Style) => {
    for (const [i, text] of Object.entries(gains)) draw(img, text!, centre(+i), bottom, h, style);
  };
  row(main, s0.y - 0.033 * unit, 21.5, {});
  row(extra, s0.y - 0.09 * unit, 19, { palm });
  if (near) nearCap(img, s0.y, s0.y + s0.height);
  if (near === 1731) raiseCap(img, s0.y + s0.height * 1.15, s0.y + s0.height * 1.85);
  /** 상한이 적힌 줄 */
  const caps: NormRect = [
    s0.x / WIDTH,
    (s0.y + s0.height * 1.15) / HEIGHT,
    (5 * (s1.x - s0.x)) / WIDTH,
    (s0.height * 0.7) / HEIGHT,
  ];
  /** 추가 스킬 Pt의 자리 */
  const pill: NormRect = [
    (centre(5) - 30) / WIDTH,
    (s0.y - 0.135 * unit) / HEIGHT,
    60 / WIDTH,
    (0.04 * unit) / HEIGHT,
  ];
  return { img, pill, caps };
}
/** 화면의 자리(프레임 px). 모두 `power`와 같은 배치다 */
const regionOf = async (name: string) => {
  const { layout, area } = await analyzer().ingest(await power, { profiles: loadScreenProfiles() });
  return normRect(layout!.regions![name]!, area);
};
/**
 * 그 칸에 빗금을 긋는다: 그림이 바뀌어 다시 읽게 되고, 숫자면 모양으로는 못 읽는다. 글자는 `RunOptions`로 정해 준다.
 * gap = 빗금 사이(px)
 */
async function hatched(from: RgbaImage, name: string, gap: number): Promise<RgbaImage> {
  const img = { ...from, data: new Uint8ClampedArray(from.data) };
  const r = await regionOf(name);
  for (let y = Math.round(r.y); y < r.y + r.height; y++)
    for (let x = Math.round(r.x); x < r.x + r.width; x++)
      img.data.set(
        (x + y) % gap < gap / 4 ? [90, 60, 40] : [250, 250, 250],
        (y * img.width + x) * 4,
      );
  return img;
}
const otherDate = (from: RgbaImage) => hatched(from, 'date', 9);
interface RunOptions {
  /** 그 프레임에서 시기로 읽히는 글자. 없으면 글자 인식을 쓰지 않는다 */
  date?: (frame: number) => string;
  /** 시기 말고 글자 인식으로 읽는 칸의 글자(모양으로 못 읽은 숫자) */
  other?: (frame: number) => string;
  onHud?: (e: Extract<RecognitionEvent, { type: 'training-hud' }>) => void;
  /** 그 자리를 자르다가 오류가 나게 한다 */
  fails?: (frame: number, rect: Rect) => boolean;
}
type GainEvent = Extract<RecognitionEvent, { type: 'training-menu' | 'training-special' }>;
/** 낸 사건을 모두, 낸 프레임 번호와 함께 */
async function eventsOf(
  images: RgbaImage[],
  occlusions: (frame: number) => NormRect[] = () => [],
  type: GainEvent['type'] = 'training-menu',
  { date, other, onHud, fails }: RunOptions = {},
) {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const out: { frame: number; event: GainEvent }[] = [];
  let index = 0;
  const local = localAnalyzer(analyzer());
  // 가장 넓은 칸이 시기 줄이다. 다른 글자는 정해 주지 않으면 못 읽는다
  const recognize = async (image: { width?: number }) => {
    const text = (image.width ?? 0) > 300 ? date!(index) : (other?.(index) ?? '');
    return { text, lines: [{ text, confidence: 90, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }] };
  };
  await createCapturePipeline({
    source: arraySource(
      images.map((image, i) => async () => {
        index = i;
        return image;
      }),
      { intervalMs: 600 },
    ),
    analyzer: {
      ...local,
      crop: async (id, rect, maxWidth) => {
        if (fails?.(index, rect)) throw new Error('crop');
        return local.crop(id, rect, maxWidth);
      },
    },
    profiles: loadScreenProfiles(),
    registry,
    ocr: date ? ({ recognize, dispose: async () => undefined } as OcrEngine) : null,
    occlusions: () => occlusions(index),
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => {
      if (e.type === 'training-hud') onHud?.(e);
      if (e.type === type) out.push({ frame: index, event: e as GainEvent });
    },
  }).run();
  return out;
}
async function run(...args: Parameters<typeof eventsOf>) {
  const out = (await eventsOf(...args)).map(({ event: { gains, skillPt } }) => ({
    gains,
    skillPt,
  }));
  // 선택 칸(얼굴, 우정)이 늦게 정해져 같은 값을 다시 낸 것은 뺀다
  return out.filter((e, i) => JSON.stringify(e) !== JSON.stringify(out[i - 1]));
}
const times = <T>(n: number, v: T) => Array.from({ length: n }, () => v);

describe('훈련 메뉴', () => {
  it('상한에 닿은 칸은 0으로 낸다. 고른 훈련이 상한이어도, 다른 스탯이 더 올라도 낸다(D496)', async () => {
    const one = await menu({ 0: '+0', 1: '+11', 2: '+20', 5: '+16' });
    expect(await run(times(4, one.img))).toEqual([{ gains: [0, 11, 20, 0, 0], skillPt: 16 }]);
    const own = await menu({ 0: '+0', 1: '+10', 2: '+0', 5: '+16' });
    expect(await run(times(4, own.img))).toEqual([{ gains: [0, 10, 0, 0, 0], skillPt: 16 }]);
  });

  it('고른 훈련의 숫자가 아예 없으면 전처럼 내지 않는다', async () => {
    const { img } = await menu({ 1: '+10', 5: '+16' });
    expect(await run(times(8, img))).toEqual([]);
  });

  it('추가 스킬 Pt 20 이상을 야자수 옆에서 읽어 한 번에 마친다(D497)', async () => {
    const { img } = await menu(
      { 1: '+11', 2: '+20', 5: '+50' },
      { 1: '+5', 2: '+10', 5: '+25' },
      true,
    );
    expect(await run(times(6, img))).toEqual([{ gains: [0, 16, 30, 0, 0], skillPt: 75 }]);
  });

  it('못 읽은 칸이 남아 거듭 읽어도, 튄 값이 낸 값을 바꾸지 않는다(D497)', async () => {
    const extra = { 1: '+5', 2: '+10', 5: '+25' };
    const good = await menu({ 1: '+11', 2: '+20', 5: '+50' }, extra);
    const bad = await menu({ 1: '+1', 2: '+20', 5: '+50' }, extra);
    const right = { gains: [0, 16, 30, 0, 0], skillPt: 50 };
    const [g, b] = [good.img, bad.img];
    expect(await run([g, g, b, b, g, g, b, b, g], () => [good.pill])).toEqual([right]);
    // 처음에 잘못 냈으면 맞는 값이 더 여러 번 읽힌 뒤에 고치고, 다시 오가지 않는다
    expect(await run([b, b, g, g, g, g, b, b, g], () => [good.pill])).toEqual([
      { ...right, gains: [0, 6, 30, 0, 0] },
      right,
    ]);
  });

  it('표가 갈린 채로 마치지 않는다: 가림이 걷히며 값이 다 차도 맞는 값으로 고친다(D497)', async () => {
    const extra = { 1: '+5', 2: '+10', 5: '+25' };
    const good = await menu({ 1: '+11', 2: '+20', 5: '+50' }, extra);
    const bad = await menu({ 1: '+1', 2: '+20', 5: '+50' }, extra);
    const [g, b] = [good.img, bad.img];
    // +1과 +11이 두 번씩 읽힌 때에 추가 스킬 Pt까지 다 읽힌다
    const got = await run([b, b, g, g, g, g, g], (i) => (i < 2 ? [good.pill] : []));
    expect(got[0]).toEqual({ gains: [0, 6, 30, 0, 0], skillPt: 50 });
    expect(got.at(-1)).toEqual({ gains: [0, 16, 30, 0, 0], skillPt: 75 });
  });

  it('숫자가 나온 뒤의 빈칸도 맞서는 표다: 빈칸과 표가 같으면 마치지 않는다(D497)', async () => {
    const extra = { 1: '+5', 2: '+10', 5: '+25' };
    const b = await menu({ 1: '+1', 2: '+20', 5: '+50' }, extra);
    const none = (await menu({ 2: '+20', 5: '+50' }, extra)).img;
    const g = (await menu({ 1: '+11', 2: '+20', 5: '+50' }, extra)).img;
    // 가림이 걷히며 추가 스킬 Pt가 읽히는 동안 스태미나의 큰 숫자가 비었다가 맞게 나온다
    const got = await run([b.img, b.img, none, none, g, g, g, g], (i) => (i < 2 ? [b.pill] : []));
    expect(got[0]).toEqual({ gains: [0, 6, 30, 0, 0], skillPt: 50 });
    expect(got.at(-1)).toEqual({ gains: [0, 16, 30, 0, 0], skillPt: 75 });
  });

  it('한 번만 보인 +0으로 상한을 정하지 않는다. 이어서 보이면 정한다(D496)', async () => {
    const none = (await menu({ 1: '+10', 5: '+16' })).img;
    const zero = (await menu({ 1: '+10', 2: '+0', 5: '+16' })).img;
    expect(await run([none, zero, none, zero, none])).toEqual([]);
    expect(await run([none, zero, zero])).toEqual([{ gains: [0, 10, 0, 0, 0], skillPt: 16 }]);
  });
});

describe('훈련 메뉴: 상한의 +0', () => {
  it('낸 +0은 몇 프레임 튄 값에 밀리지 않는다(D496)', async () => {
    const zero = await menu({ 1: '+6', 2: '+0', 5: '+16' }, { 5: '+25' });
    const odd = (await menu({ 1: '+6', 2: '+9', 5: '+16' }, { 5: '+25' })).img;
    const z = zero.img;
    expect(await run([z, z, odd, odd, z, z], () => [zero.pill])).toEqual([
      { gains: [0, 6, 0, 0, 0], skillPt: 16 },
    ]);
  });
});

describe('훈련 메뉴: 상한 직전(D507)', () => {
  const near = (main: Gains, extra: Gains = {}, cap: 1718 | 1731 = 1718) =>
    menu(main, extra, false, power, cap);

  it('고른 스탯이 남은 상한만큼만 오르면, 다른 스탯이 더 올라도 낸다', async () => {
    const { img } = await near({ 1: '+6', 2: '+7', 5: '+16' }, { 1: '+5', 5: '+10' });
    expect(await run(times(6, img))).toEqual([{ gains: [0, 11, 7, 0, 0], skillPt: 26 }]);
  });

  it('다른 칸이 몇 프레임마다 튀어 네 번 이어지지 않아도 낸다', async () => {
    const a = (await near({ 1: '+11', 2: '+7', 5: '+56' })).img;
    const b = (await near({ 1: '+11', 2: '+7', 5: '+5' })).img;
    const got = await run([a, a, b, a, a, b, a, a, b, a, a, b]);
    expect(got).toEqual([{ gains: [0, 11, 7, 0, 0], skillPt: 56 }]);
  });

  it('남은 상한과 다르게 읽혔거나 상한이 멀면 전처럼 비운다', async () => {
    const blankRead = { gains: Array(5).fill(null), skillPt: 16 };
    const gains = { 1: '+11', 2: '+6', 5: '+16' };
    expect(await run(times(8, (await near(gains)).img))).toEqual([blankRead]);
    const far = await menu({ ...gains, 2: '+7' });
    expect(await run(times(8, far.img))).toEqual([blankRead]);
  });

  it('상한이 가려져 비웠어도 걷히면 고쳐 내고, 다시 가려도 되돌리지 않는다', async () => {
    const { img, caps } = await near({ 1: '+11', 2: '+7', 5: '+16' });
    const got = await run(times(20, img), (i) => (i < 8 || i >= 13 ? [caps] : []));
    expect(got).toEqual([
      { gains: Array(5).fill(null), skillPt: 16 },
      { gains: [0, 11, 7, 0, 0], skillPt: 16 },
    ]);
  });

  it('앞 턴의 상한으로 정하지 않는다: 오른 상한이 가려졌으면 비우고, 걷히면 고쳐 낸다', async () => {
    const before = await near({ 1: '+6', 2: '+7', 5: '+16' });
    const odd = (await near({ 1: '+11', 2: '+7', 5: '+16' }, {}, 1731)).img;
    const right = (await near({ 1: '+25', 2: '+20', 5: '+16' }, {}, 1731)).img;
    // 훈련 메뉴를 떠났다가 다음 턴의 메뉴로 들어온다. 상한은 그사이 1718에서 1731로 올랐다
    const away = blank(WIDTH, HEIGHT);
    const images = [
      ...times(4, before.img),
      ...times(2, away),
      ...times(2, odd),
      ...times(14, right),
    ];
    const got = await run(images, (i) => (i >= 6 && i < 15 ? [before.caps] : []));
    expect(got).toEqual([
      { gains: [0, 6, 7, 0, 0], skillPt: 16 },
      { gains: Array(5).fill(null), skillPt: 16 },
      { gains: [0, 25, 20, 0, 0], skillPt: 16 },
    ]);
  });

  it.each([
    ['가려진', true],
    ['보이는', false],
  ])(
    '새 턴에 앞 턴의 상한으로 한 번 잘못 읽은 것으로는 정하지 않는다(그 뒤로 상한이 %s 채)',
    async (_how, hidden) => {
      const before = await near({ 1: '+6', 2: '+7', 5: '+16' });
      const gains = { 1: '+11', 2: '+7', 5: '+16' };
      // 상한은 1731로 올랐는데 첫 프레임만 1718로 읽힌다
      const misread = (await near(gains)).img;
      const odd = (await near(gains, {}, 1731)).img;
      const right = (await near({ 1: '+25', 2: '+20', 5: '+16' }, {}, 1731)).img;
      const images = [
        ...times(4, before.img),
        ...times(2, blank(WIDTH, HEIGHT)),
        misread,
        ...times(2, odd),
        ...times(8, right),
      ];
      const got = await run(images, (i) => (hidden && (i === 7 || i === 8) ? [before.caps] : []));
      expect(got).toEqual([
        { gains: [0, 6, 7, 0, 0], skillPt: 16 },
        { gains: [0, 25, 20, 0, 0], skillPt: 16 },
      ]);
    },
  );

  it('다시 들어온 첫 프레임을 읽다가 오류가 나도 앞에서 확인한 상한을 쓰지 않는다', async () => {
    const before = await near({ 1: '+6', 2: '+7', 5: '+16' });
    const odd = (await near({ 1: '+11', 2: '+7', 5: '+16' }, {}, 1731)).img;
    const right = (await near({ 1: '+25', 2: '+20', 5: '+16' }, {}, 1731)).img;
    const hp = await regionOf('energy');
    const [x, y] = [hp.x + hp.width / 2, hp.y + hp.height / 2];
    const AGAIN = 6;
    let failed = 0;
    const images = [
      ...times(4, before.img),
      ...times(2, blank(WIDTH, HEIGHT)),
      ...times(3, odd),
      ...times(14, right),
    ];
    const got = await run(
      images,
      (i) => (i >= AGAIN && i < 16 ? [before.caps] : []),
      'training-menu',
      {
        // 체력은 상한보다 먼저 읽고, 여기서 난 오류는 그 프레임의 HUD를 통째로 버린다
        fails: (i, r) => {
          const hit = i === AGAIN && r.x < x && x < r.x + r.width && r.y < y && y < r.y + r.height;
          if (hit) failed++;
          return hit;
        },
      },
    );
    expect(failed).toBeGreaterThan(0);
    expect(got).toEqual([
      { gains: [0, 6, 7, 0, 0], skillPt: 16 },
      { gains: Array(5).fill(null), skillPt: 16 },
      { gains: [0, 25, 20, 0, 0], skillPt: 16 },
    ]);
  });

  describe('중간 화면을 놓쳐 같은 훈련을 고른 메뉴가 이어질 때', () => {
    const TURN = 3;
    it('턴이 바뀌었으면 메뉴에 새로 들어온 것이다: 앞 턴의 남은 상한을 쓰지 않는다', async () => {
      const extra = { 5: '+10' };
      const before = await near({ 1: '+6', 2: '+7', 5: '+16' }, extra);
      const next = async (main: Gains) => otherDate((await near(main, extra, 1731)).img);
      const odd = await next({ 1: '+11', 2: '+7', 5: '+16' });
      const right = await next({ 1: '+25', 2: '+20', 5: '+16' });
      const got = await eventsOf(
        [...times(TURN, before.img), ...times(6, odd), ...times(8, right)],
        // 추가 스킬 Pt는 끝까지 가려, 앞 턴의 읽기가 마치지 않은 채 이어진다
        (i) => (i >= TURN && i < TURN + 6 ? [before.pill, before.caps] : [before.pill]),
        'training-menu',
        { date: (i) => (i < TURN ? '클래식급 7월 전반' : '클래식급 7월 후반') },
      );
      const seen = got.map(({ event }) => JSON.stringify([event.key, event.gains]));
      expect([...new Set(seen)].map((x) => JSON.parse(x))).toEqual([
        ['m1:power', [0, 6, 7, 0, 0]],
        ['m2:power', Array(5).fill(null)],
        ['m2:power', [0, 25, 20, 0, 0]],
      ]);
    });

    it('시기 글자만 조금 다르게 읽혔으면 같은 턴이다: 낸 상승량을 다시 내지 않는다', async () => {
      const { img } = await near({ 1: '+11', 2: '+7', 5: '+16' });
      const got = await eventsOf(
        [...times(TURN + 5, img), ...times(8, await otherDate(img))],
        () => [],
        'training-menu',
        { date: (i) => (i < TURN + 5 ? '클래식급 7월 전반' : '클래식금7월 전반') },
      );
      expect(new Set(got.map(({ event }) => event.key))).toEqual(new Set(['m1:power']));
      expect(got.filter((e) => e.frame >= TURN + 5)).toEqual([]);
    });

    /** 앞 턴(1718까지 7 남음)과 새 턴(1731, 상한이 가려졌다가 걷힘)의 메뉴가 바로 이어질 때 낸 [key, 상승량] */
    const acrossTurns = async (first: string, second: string) => {
      const before = await near({ 1: '+6', 2: '+7', 5: '+16' });
      const next = async (main: Gains) => otherDate((await near(main, {}, 1731)).img);
      const odd = await next({ 1: '+11', 2: '+7', 5: '+16' });
      const right = await next({ 1: '+25', 2: '+20', 5: '+16' });
      const got = await eventsOf(
        [...times(TURN, before.img), ...times(6, odd), ...times(8, right)],
        (i) => (i >= TURN && i < TURN + 6 ? [before.caps] : []),
        'training-menu',
        { date: (i) => (i < TURN ? first : second) },
      );
      const seen = got.map(({ event }) => JSON.stringify([event.key, event.gains]));
      return [...new Set(seen)].map((x) => JSON.parse(x) as unknown);
    };
    it.each([
      ['월을 잘못 읽었어도 전후반이 다르면', '주니어급 11월 전반', '주니어급 14월 후반'],
      ['파이널즈의 다음 경기면', 'URA 파이널즈 준결승', 'URA 파이널즈 결승'],
    ])('%s 새 턴이다(기록의 턴과 같게)', async (_why, first, second) => {
      expect(await acrossTurns(first, second)).toEqual([
        ['m1:power', [0, 6, 7, 0, 0]],
        ['m2:power', Array(5).fill(null)],
        ['m2:power', [0, 25, 20, 0, 0]],
      ]);
    });

    it.each([
      ['클래식급 7월 전반', '클래식금 7월 전반'],
      ['URA 파이널즈 준결승', 'URA Finals Semi'],
    ])(
      '같은 턴의 시기를 다르게 읽은 사이에 상한이 가려져도, 읽어 둔 표를 잃지 않는다(%s → %s)',
      async (first, second) => {
        const shown = await near({ 1: '+11', 2: '+7', 5: '+16' });
        const again = await otherDate(shown.img);
        // 상한은 첫 두 장에서만 보이고, 둘째 장부터 시기가 다르게 읽힌다
        const got = await eventsOf(
          [shown.img, ...times(9, again)],
          (i) => (i < 2 ? [] : [shown.caps]),
          'training-menu',
          { date: (i) => (i < 1 ? first : second) },
        );
        const seen = got.map(({ event }) => JSON.stringify([event.key, event.gains]));
        expect([...new Set(seen)].map((x) => JSON.parse(x))).toEqual([
          ['m1:power', [0, 11, 7, 0, 0]],
        ]);
      },
    );

    it('데뷔까지 남은 턴이 있을 수 없는 수로 읽혔다 돌아와도 같은 턴이다(8 → 44 → 8)', async () => {
      const shown = await near({ 1: '+11', 2: '+7', 5: '+16' });
      const odd = await hatched(shown.img, 'turns', 36);
      const left: (number | null)[] = [];
      const got = await eventsOf(
        [...times(4, shown.img), ...times(8, odd), ...times(6, shown.img)],
        (i) => (i < 4 ? [] : [shown.caps]),
        'training-menu',
        {
          date: () => '주니어급 데뷔 이전',
          other: (i) => (i >= 4 && i < 12 ? '44' : ''),
          onHud: (e) => left.push(e.turnsLeft),
        },
      );
      const read = left.filter((v) => v !== null);
      expect(read.filter((v, i) => v !== read[i - 1])).toEqual([8, 44, 8]);
      const seen = got.map(({ event }) => JSON.stringify([event.key, event.gains]));
      expect([...new Set(seen)].map((x) => JSON.parse(x))).toEqual([
        ['m1:power', [0, 11, 7, 0, 0]],
      ]);
    });
  });

  it('이미 낸 상승량은 상한이 뒤늦게 드러나도 다시 내지 않는다', async () => {
    const OPEN = 12;
    const { img, caps, pill } = await near({ 1: '+6', 2: '+7', 5: '+16' }, { 5: '+10' });
    const got = await eventsOf(times(OPEN + 8, img), (i) => (i < OPEN ? [pill, caps] : [pill]));
    expect(got.map(({ event: { gains, skillPt } }) => ({ gains, skillPt }))[0]).toEqual({
      gains: [0, 6, 7, 0, 0],
      skillPt: 16,
    });
    expect(got.filter((e) => e.frame >= OPEN)).toEqual([]);
  });

  it('이미 낸 상승량이면 상한이 드러나도 다 쓴 읽기를 다시 시작하지 않는다', async () => {
    const OPEN = 30;
    const main = { 1: '+6', 2: '+7', 5: '+16' };
    // `+05`는 못 읽은 것으로 남아 끝까지 읽게 한다. 그 뒤의 `+10`은 읽기를 다시 시작해야만 보인다
    const { img, caps } = await near(main, { 5: '+05' });
    const later = (await near(main, { 5: '+10' })).img;
    const got = await eventsOf([...times(OPEN, img), ...times(8, later)], (i) =>
      i < OPEN ? [caps] : [],
    );
    expect(got[0]!.event).toMatchObject({ gains: [0, 6, 7, 0, 0], skillPt: 16 });
    expect(got.filter((e) => e.frame >= OPEN)).toEqual([]);
  });

  it('다 읽어 본 뒤에 상한이 걷혀도 비운 것을 한 번만 고쳐 낸다', async () => {
    const OPEN = 30;
    const { img, caps } = await near({ 1: '+11', 2: '+7', 5: '+16' });
    const got = await eventsOf(times(OPEN + 12, img), (i) => (i < OPEN ? [caps] : []));
    const [hidden, open] = [got.filter((e) => e.frame < OPEN), got.filter((e) => e.frame >= OPEN)];
    expect(hidden.length).toBeGreaterThan(0);
    for (const { event } of hidden) expect(event.gains).toEqual(Array(5).fill(null));
    expect(open.map(({ event }) => event.gains)).toEqual([[0, 11, 7, 0, 0]]);
  });
});

describe('섬 특훈', () => {
  it('한 번만 보인 +0으로 서둘러 내지 않는다. 이어서 보이면 바로 낸다(D496)', async () => {
    const rest = { 1: '+10', 2: '+11', 3: '+20', 4: '+6', 5: '+16' };
    const none = (await menu(rest, {}, false, special)).img;
    const zero = (await menu({ ...rest, 0: '+0' }, {}, false, special)).img;
    const read = (images: RgbaImage[]) => run(images, () => [], 'training-special');
    expect(await read([none, zero, none])).toEqual([]);
    expect(await read([none, zero, zero])).toEqual([{ gains: [0, 10, 11, 20, 6], skillPt: 16 }]);
  });
});
