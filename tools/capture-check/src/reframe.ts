/**
 * 실제 캡처를 다른 화면비로 다시 짠다(T24). 그림을 저장소에 두지 않고 시험이 그때그때 만든다.
 *
 * 게임(Unity)은 9:16보다 긴 화면에서는 폭에, 넓은 화면에서는 높이에 맞춰 커지고, UI 조각은 저마다 위·아래·가운데와
 * 왼쪽·오른쪽·가운데에 붙는다. 그래서 조각을 떼어 붙는 자리에서 같은 거리에 다시 놓고, 사이는 흐린 배경으로 채운다.
 * 사람과 배경 그림, 새로 드러나는 목록 줄은 진짜가 아니다. 붙는 자리가 맞는지는 두 화면비의 실제 캡처가 모두 있는 화면에서만
 * 확인할 수 있다(`reframe.test.ts`).
 */
import path from 'node:path';
import sharp from 'sharp';
import type { NormRect } from '@uma/schema/capture';
import type { Rect } from '@uma/vision';
import { ROOT } from './harness.ts';

export interface Image {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

type X = 'left' | 'center' | 'right';
/**
 * top·center·bottom은 노치를 뺀 게임 영역 기준이고, middle은 노치까지 넣은 화면의 가운데다. 접은 폴드 실측: 육성의 대화창과
 * 선택지는 center, 확인 창·우마무스메 상세·재획득은 middle이다
 */
type Y = 'top' | 'center' | 'middle' | 'bottom';
export interface Piece {
  /** 원본에서의 자리: 왼쪽, 위, 오른쪽, 아래(0~1) */
  at: readonly [number, number, number, number];
  x: X;
  y: Y;
}
/** 화면 높이만큼 늘어나는 목록: 위쪽은 위에, 아래쪽은 아래에 붙고, 모자란 줄은 같은 줄을 되풀이한다 */
interface List {
  at: Piece['at'];
  /** 한 줄의 높이(0~1) */
  pitch: number;
}
export interface Screen {
  pieces: readonly Piece[];
  list?: List;
  /** 이 높이 아래는 이 색의 판이다 */
  sheet?: { from: number; color: string };
  /** 뒤의 장면을 어둡게 하는 화면(이벤트) */
  dim?: boolean;
}

/** 조각 하나: 붙는 자리와 원본의 왼쪽·위·오른쪽·아래 */
export const p = (x: X, y: Y, ...at: [number, number, number, number]): Piece => ({ at, x, y });

const TITLE = p('left', 'top', 0, 0, 0.29, 0.03);
const TOP = p('center', 'top', 0.062, 0.029, 0.945, 0.147);
const MENU = p('right', 'bottom', 0.315, 0.925, 1, 1);
const BACK = p('left', 'bottom', 0.02, 0.925, 0.185, 1);
const BANNER = p('left', 'top', 0, 0.15, 0.755, 0.24);
const PLAN = p('left', 'top', 0.01, 0.147, 0.275, 0.58);
const DIALOG = p('center', 'middle', 0.055, 0.02, 0.945, 0.98);

const SKILLS = {
  sheet: { from: 0.36, color: '#f4f2f8' },
  list: { at: [0.062, 0.365, 0.945, 0.755], pitch: 0.1415 },
  pieces: [TITLE, p('center', 'top', 0.055, 0.155, 0.945, 0.36), BACK, MENU].concat(
    p('center', 'bottom', 0.062, 0.755, 0.945, 0.925),
  ),
} satisfies Screen;

/** 태블릿 캡처(0.63)의 조각. 붙는 자리를 실제 두 화면비로 본 것과 짐작한 것은 T24 지시서의 표에 있다 */
export const TABLET = {
  main: {
    pieces: [TITLE, TOP, PLAN, p('right', 'top', 0.845, 0.147, 0.985, 0.235), MENU].concat(
      p('center', 'bottom', 0.062, 0.565, 0.938, 0.925),
    ),
  },
  menu: {
    pieces: [TITLE, TOP, p('left', 'top', 0.01, 0.235, 0.275, 0.58), BANNER]
      .concat(p('right', 'top', 0.83, 0.147, 0.965, 0.5), BACK, MENU)
      .concat(p('center', 'bottom', 0.055, 0.585, 0.945, 0.92)),
  },
  event: {
    dim: true,
    pieces: [TITLE, TOP, BANNER, MENU, p('center', 'center', 0.062, 0.25, 0.938, 0.895)],
  },
  inherit: { pieces: [MENU, p('center', 'center', 0.062, 0.545, 0.938, 0.895)] },
  skills: SKILLS,
  /** 게임의 '설명 생략'을 켠 짧은 줄 */
  shortSkills: { ...SKILLS, list: { ...SKILLS.list, pitch: 291 / 3040 } },
  dialog: { pieces: [DIALOG] },
  owned: {
    list: { at: [0.055, 0.07, 0.945, 0.755], pitch: 0.1262 },
    pieces: [p('left', 'top', 0, 0, 0.43, 0.04), p('left', 'bottom', 0.015, 0.808, 0.175, 0.875)]
      .concat(p('center', 'bottom', 0.055, 0.755, 0.945, 0.803))
      .concat(p('center', 'bottom', 0.055, 0.9, 0.945, 1)),
  },
} satisfies Record<string, Screen>;

/** 접은 폴드의 재획득(FAC-11). 위쪽 띠부터 [닫기]까지는 가운데, [인자 확정]은 아래에 붙는다고 본다 */
export const FOLD_REROLL: Screen = {
  pieces: [p('center', 'middle', 0, 0.05, 1, 0.88), p('center', 'bottom', 0.2, 0.88, 0.8, 0.98)],
};

export interface Target {
  /** 게임 영역의 화면비(폭/높이) */
  aspect: number;
  /** 게임이 쓰지 않는 위쪽 자리(게임 폭 대비). 배경만 보인다 */
  notch?: number;
  /** 아래의 검은 단추 막대(게임 폭 대비) */
  bar?: number;
}
export interface Reframed {
  image: Image;
  /** 안드로이드가 알려 주는 게임 영역 후보 */
  safe: NormRect[];
  /** 원본의 자리가 옮긴 그림의 어디인지(px) */
  place: (p: Piece) => Rect;
}

/** 기준 폭(9:16 세로 기둥의 폭) */
const unitOf = (w: number, h: number) => Math.min(w, (h * 9) / 16);

/** 앱이 받는 크기: 짧은 변 720, 넓은 화면(0.7 이상)은 1080 */
export const appWidth = (aspect: number) => (aspect > 0.7 ? 1080 : 720);

const toImage = async (s: sharp.Sharp): Promise<Image> => {
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
};

export async function reframe(file: string, screen: Screen, t: Target): Promise<Reframed> {
  const src = path.join(ROOT, 'fixtures/capture', file);
  const meta = await sharp(src).metadata();
  const { width: gw, height: gh } = meta;
  const u0 = unitOf(gw, gh);

  const W = appWidth(t.aspect);
  const H = Math.round(W / t.aspect);
  const top = Math.round((t.notch ?? 0) * W);
  const bar = Math.round((t.bar ?? 0) * W);
  const k = unitOf(W, H) / u0;
  const full = H + top + bar;

  const cut = async (l: number, tp: number, r: number, b: number) => {
    const left = Math.max(0, Math.round(l));
    const up = Math.max(0, Math.round(tp));
    const width = Math.min(meta.width, Math.round(r)) - left;
    const height = Math.min(meta.height, Math.round(b)) - up;
    return sharp(src)
      .extract({ left, top: up, width, height })
      .resize(Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k)), {
        fit: 'fill',
      })
      .png({ compressionLevel: 0 })
      .toBuffer();
  };
  const layers: sharp.OverlayOptions[] = [];
  /** 캔버스 밖으로 나가는 만큼 잘라 얹는다 */
  const put = async (input: Buffer, left: number, up: number) => {
    const m = await sharp(input).metadata();
    const [x, y] = [Math.round(left), Math.round(up)];
    const [cx, cy] = [Math.max(0, -x), Math.max(0, -y)];
    const width = Math.min(m.width - cx, W - Math.max(0, x));
    const height = Math.min(m.height - cy, full - Math.max(0, y));
    if (width <= 0 || height <= 0) return;
    const part = await sharp(input).extract({ left: cx, top: cy, width, height }).toBuffer();
    layers.push({ input: part, left: Math.max(0, x), top: Math.max(0, y) });
  };
  const placeX = (l: number, x: X) =>
    x === 'left' ? l * k : x === 'right' ? W - (gw - l) * k : W / 2 + (l - gw / 2) * k;
  const placeY = (y0: number, y: Y) =>
    y === 'top'
      ? top + y0 * k
      : y === 'bottom'
        ? top + H - (gh - y0) * k
        : (y === 'middle' ? top + H : top * 2 + H) / 2 + (y0 - gh / 2) * k;

  if (screen.sheet) {
    const y = Math.round(top + screen.sheet.from * gh * k);
    const input = await sharp({
      create: { width: W, height: full - y, channels: 3, background: screen.sheet.color },
    })
      .png()
      .toBuffer();
    layers.push({ input, left: 0, top: y });
  }
  if (screen.list) {
    const { at, pitch } = screen.list;
    const [l, y0, r, y1] = [at[0] * gw, at[1] * gh, at[2] * gw, at[3] * gh];
    const start = placeY(y0, 'top');
    const end = placeY(y1, 'bottom');
    const step = Math.floor((y1 - y0) / (pitch * gh)) * pitch * gh;
    // 원본 목록을 다 보인 뒤에는 이어지는 줄 자리에서 되풀이한다
    for (let from = y0, y = start; y < end - 1;) {
      const height = Math.min(y1 - from, (end - y) / k);
      await put(await cut(l, from, r, from + height), placeX(l, 'center'), y);
      y += height * k;
      from = y1 - step;
    }
  }
  for (const { at, x, y } of screen.pieces) {
    const [l, y0] = [at[0] * gw, at[1] * gh];
    const piece = await cut(l, y0, at[2] * gw, at[3] * gh);
    await put(piece, placeX(l, x), placeY(y0, y));
  }
  if (bar) {
    const input = await sharp({
      create: { width: W, height: bar, channels: 3, background: '#000' },
    })
      .png()
      .toBuffer();
    layers.push({ input, left: 0, top: full - bar });
  }
  // 배경: 원본을 흐리게 늘린 것. 조각의 옛 자리가 흔적으로 남아 화면으로 읽히지 않게 많이 흐린다
  const back = await sharp(src).resize(36, 64, { fit: 'fill' }).blur(4).toBuffer();
  const base = sharp(back)
    .resize(W, full, { fit: 'fill' })
    .modulate({ brightness: screen.dim ? 0.5 : 1 });
  const image = await toImage(
    sharp(await base.composite(layers).png({ compressionLevel: 0 }).toBuffer()),
  );
  const place = ({ at, x, y }: Piece): Rect => ({
    x: placeX(at[0] * gw, x),
    y: placeY(at[1] * gh, y),
    width: (at[2] - at[0]) * gw * k,
    height: (at[3] - at[1]) * gh * k,
  });
  return { image, safe: top || bar ? [[0, top / full, 1, H / full]] : [], place };
}
