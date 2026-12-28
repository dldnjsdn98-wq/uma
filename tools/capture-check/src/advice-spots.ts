/**
 * 추천 테두리(T26)를 `training-spots`가 준 자리에 그리고, 안드로이드의 OutlineEraser처럼 메운다. 그려도 읽는 값이 그대로인지
 * 시험하는 데 쓴다. 두께와 불투명도는 안드로이드와 같다(2dp, 좁은 폰 기준으로 넉넉히)
 */
import type { NormRect, TrainingSpot } from '@uma/schema/capture';
import type { Image } from './reframe.ts';

/** 선의 두께: 게임 열 폭 대비. 폭 360dp인 폰의 2dp */
const STROKE = 2 / 360;
/** 메울 때 선 바깥으로 더 메우는 폭(OutlineEraser.BLUR) */
const BLUR = 2;
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

function boxes(img: Image, s: TrainingSpot) {
  const px = ([x, y, w, h]: NormRect): Box => [
    x * img.width,
    y * img.height,
    (x + w) * img.width,
    (y + h) * img.height,
  ];
  const t = Math.min(img.width, (img.height * 9) / 16) * STROKE;
  const [x0, y0, x1, y1] = px(s.rect);
  const lines: { box: Box; vertical: boolean }[] = [
    { box: [x0 - t, y0, x0, y1], vertical: false },
    { box: [x1, y0, x1 + t, y1], vertical: false },
    { box: [x0 - t, y0 - t, x1 + t, y0], vertical: true },
    { box: [x0 - t, y1, x1 + t, y1 + t], vertical: true },
  ];
  return { lines, tag: px(s.tag) };
}

const copy = (img: Image): Image => ({ ...img, data: new Uint8ClampedArray(img.data) });

/** 테두리와 글자 칸을 그린다. 글자 칸에는 획처럼 흰 줄을 넣는다 */
export function drawAdvice(
  img: Image,
  spots: readonly TrainingSpot[],
  color: readonly [number, number, number],
  alpha = 0.8,
): Image {
  const out = copy(img);
  const fill = (b: Box, colorAt: (x: number, y: number) => readonly number[]) => {
    for (let y = Math.max(0, Math.round(b[1])); y < Math.min(img.height, Math.round(b[3])); y++)
      for (let x = Math.max(0, Math.round(b[0])); x < Math.min(img.width, Math.round(b[2])); x++) {
        const i = (y * img.width + x) * 4;
        const c = colorAt(x, y);
        for (let k = 0; k < 3; k++)
          out.data[i + k] = c[k]! * alpha + img.data[i + k]! * (1 - alpha);
      }
  };
  for (const s of spots) {
    const { lines, tag } = boxes(img, s);
    for (const { box } of lines) fill(box, () => color);
    fill(tag, (x, y) => ((x >> 1) % 4 === 0 && (y >> 2) % 3 ? [255, 255, 255] : color));
  }
  return out;
}

/** 그린 자리를 바깥 픽셀 사이의 색으로 잇는다 */
export function eraseAdvice(img: Image, spots: readonly TrainingSpot[]): Image {
  const out = copy(img);
  const at = (x: number, y: number) => (y * img.width + x) * 4;
  const fill = (b: Box, vertical: boolean) => {
    const x0 = Math.max(0, Math.floor(b[0]) - BLUR);
    const y0 = Math.max(0, Math.floor(b[1]) - BLUR);
    const x1 = Math.min(img.width, Math.ceil(b[2]) + BLUR);
    const y1 = Math.min(img.height, Math.ceil(b[3]) + BLUR);
    const len = vertical ? y1 - y0 : x1 - x0;
    const clampX = (x: number) => Math.min(img.width - 1, Math.max(0, x));
    const clampY = (y: number) => Math.min(img.height - 1, Math.max(0, y));
    const before = copy(out).data;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const a = vertical ? at(x, clampY(y0 - 1)) : at(clampX(x0 - 1), y);
        const z = vertical ? at(x, clampY(y1)) : at(clampX(x1), y);
        const t = ((vertical ? y - y0 : x - x0) + 1) / (len + 1);
        for (let k = 0; k < 3; k++)
          out.data[at(x, y) + k] = before[a + k]! * (1 - t) + before[z + k]! * t;
      }
  };
  for (const s of spots) {
    const { lines, tag } = boxes(img, s);
    fill(tag, true);
    for (const { box, vertical } of lines) fill(box, vertical);
  }
  return out;
}
