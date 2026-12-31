/** 합성 게임 화면의 배치(기준점)와 화면 틀(헤더·탭·하단 메뉴), 목록 창 */
import { fill, image } from '../shared/pixels.mjs';
import { rng } from '../shared/random.mjs';

const GREEN = [110, 190, 70];
const ORANGE = [240, 140, 40];
const BLUE = [80, 140, 210];
export const PAPER = [250, 248, 242];

const MARKER_X = { 'owned-cards': 0.05, 'support-list': 0.375, 'support-detail': 0.375, 'factor-detail': 0.7, 'skill-purchase': 0.7 };
const MARKER_COLOR = { 'factor-detail': BLUE };

/**
 * 기준점 배치(T04 화면비 전체 커버): 기준 9:16 정규화 좌표 (y, h)를 실제 화면 높이 H의 픽셀로.
 * 게임처럼 긴 화면에서는 UI를 위·아래로 벌리고 목록을 늘린다(폭 단위 거리 유지).
 * 9:16이면 예전 배치와 같다. anchor: top·bottom·center·fill
 */
const BASE_ASPECT = 0.5625;
export function anchorY(y, h, anchor, W, H) {
  // 넓은 화면: 높이 기준(세로는 높이 비례). scale도 같다
  if (W / H > BASE_ASPECT) return [y * H, h * H];
  const H0 = W / BASE_ASPECT;
  switch (anchor) {
    case 'top':
      return [y * H0, h * H0];
    case 'bottom':
      return [H - (1 - y - h) * H0 - h * H0, h * H0];
    case 'center':
      return [H / 2 + (y + h / 2 - 0.5) * H0 - (h * H0) / 2, h * H0];
    case 'fill': {
      const top = y * H0;
      return [top, H - top - (1 - y - h) * H0];
    }
    default:
      return [y * H, h * H];
  }
}

/**
 * 가로 기준점 배치: 기준 9:16 정규화 (x, w)를 폭 W 픽셀로. 기준보다 넓은 화면에서만 높이 기준
 * (폭 = 높이 × 0.5625 단위, 기준점에서 높이 단위 거리 유지). 그 밖은 폭 비례. anchorX: left·center·right
 */
function anchorX(x, w, ax, W, H) {
  if (W / H <= BASE_ASPECT) return [x * W, w * W];
  const W0 = H * BASE_ASPECT;
  switch (ax) {
    case 'left':
      return [x * W0, w * W0];
    case 'right':
      return [W - (1 - x) * W0, w * W0];
    default:
      return [W / 2 + (x - 0.5) * W0, w * W0];
  }
}

/** 기준 좌표로 채우기(가로 기준점 기본 center) */
export function fillA(img, x, y, w, h, anchor, rgb, ax = 'center') {
  const [py, ph] = anchorY(y, h, anchor, img.width, img.height);
  const [px, pw] = anchor === 'scale' ? [x * img.width, w * img.width] : anchorX(x, w, ax, img.width, img.height);
  fill(img, px, py, pw, ph, rgb);
}

/** 넓은 화면의 좌우 빈 곳: 무늬 있는 배경 아트(검은 띠가 아님, 자동 자르기가 걷지 못한다) */
function backdrop(img) {
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const v = ((x >> 3) + (y >> 3)) % 2 ? 150 : 90;
      img.data.set([v, (v + x) % 255, 200 - (y % 60), 255], (y * img.width + x) * 4);
    }
}

/**
 * 화면 틀(헤더·탭·하단 메뉴). 정답 판별용 화면 종류 표시(탭 마커)를 그린다. 화면비가 달라도 기준점대로.
 * 넓은 화면(폴더블 펼침 실측 배치): 제목 띠는 왼쪽 끝, 패널·탭·하단 메뉴는 가운데(폭은 높이 비례),
 * 좌우 빈 곳은 배경 아트.
 */
export function chrome(kind, W, H, seed) {
  const r = rng(seed);
  const img = image(W, H, PAPER);
  if (W / H > BASE_ASPECT) {
    backdrop(img);
    fillA(img, 0, 0, 1, 1, 'top', PAPER);
  }
  fillA(img, 0, 0, 1, 0.06, 'top', GREEN, 'left');
  fillA(img, 0.03, 0.015, 0.35, 0.03, 'top', [255, 255, 255], 'left');
  // 시계·재화 표시(프레임마다 조금 다름)
  fillA(img, 0.8, 0.02, 0.05 + r() * 0.08, 0.015, 'top', [255, 255, 255], 'left');
  fillA(img, 0, 0.06, 1, 0.025, 'top', [235, 240, 228]);
  for (let t = 0; t < 4; t++) fillA(img, 0.05 + t * 0.235, 0.065, 0.21, 0.015, 'top', [205, 212, 198]);
  if (MARKER_X[kind] !== undefined)
    fillA(img, MARKER_X[kind] + 0.02, 0.065, 0.21, 0.015, 'top', MARKER_COLOR[kind] ?? ORANGE);
  fillA(img, 0, 0.9, 1, 0.1, 'bottom', [40, 40, 50]);
  for (let b = 0; b < 5; b++) fillA(img, 0.04 + b * 0.195, 0.92, 0.15, 0.06, 'bottom', [70, 70, 84]);
  return img;
}

const LIST = { top: 0.1, height: 0.79 };
/** 목록 창(픽셀): 위 여백은 위 기준, 아래 여백은 아래 기준(fill). 넓은 화면에서는 가운데(폭 = 높이 비례) */
export const listWindow = (W, H) => {
  const [top, h] = anchorY(LIST.top, LIST.height, 'fill', W, H);
  const [left, w] = anchorX(0, 1, 'center', W, H);
  return { top: Math.round(top), height: Math.round(h), left: Math.round(left), width: Math.round(w) };
};
