/**
 * 게임 화면 실시간 인식(T04) 측정용 **합성 화면 녹화**.
 * 실제 녹화가 아니다: 저장소의 도감 이미지(packages/assets/images)와 공개 데이터(스킬·인자 이름)로
 * 게임 목록 화면을 흉내 낸 긴 목록을 그리고, 화면 창이 그 위를 스크롤하는 프레임열을 만든다(개인정보 없음, 결정적).
 * 레이아웃은 packages/capture/profiles/default.json(합성 기준 초안)과 맞춘다.
 *
 * sharp는 호출하는 쪽이 넘긴다(이 폴더는 패키지가 아니다).
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from '../vision/synth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ASSETS = path.join(ROOT, 'packages/assets/images');
const DATA = path.join(ROOT, 'packages/data/generated');

const GREEN = [110, 190, 70];
const ORANGE = [240, 140, 40];
const BLUE = [80, 140, 210];
const PAPER = [250, 248, 242];
const LIT = [250, 200, 50];
const UNLIT = [150, 150, 165];
const GOLD = [240, 190, 40];

export const FACTOR_COLORS = {
  blue: [70, 130, 210],
  red: [215, 80, 110],
  green: [90, 175, 95],
  white: [240, 238, 232],
};

// ── 픽셀 도우미 ─────────────────────────────────────────────────────────────
function image(width, height, rgb) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  return { width, height, data };
}
function fill(img, x, y, w, h, rgb) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(img.width, Math.round(x + w));
  const y1 = Math.min(img.height, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) img.data.set(rgb, (yy * img.width + xx) * 4);
}
/** src를 dst의 (x, y)에 복사 */
function blit(dst, src, x, y) {
  for (let yy = 0; yy < src.height; yy++) {
    const ty = y + yy;
    if (ty < 0 || ty >= dst.height) continue;
    const from = yy * src.width * 4;
    dst.data.set(src.data.subarray(from, from + src.width * 4), (ty * dst.width + x) * 4);
  }
}
async function raw(sharp, input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
}
async function art(sharp, kind, id, w, h) {
  return raw(sharp, await sharp(path.join(ASSETS, kind, `${id}.webp`)).resize(w, h, { fit: 'cover' }).png().toBuffer());
}
function diamond(img, cx, cy, r, rgb) {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (Math.abs(x) + Math.abs(y) <= r) fill(img, cx + x, cy + y, 1, 1, rgb);
}
function star(img, cx, cy, r, rgb) {
  // 오각별(점 안 판정)
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) fill(img, x, y, 1, 1, rgb);
    }
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ── 화면 틀(헤더·탭·푸터) ───────────────────────────────────────────────────
const MARKER_X = { 'owned-cards': 0.05, 'support-list': 0.375, 'support-detail': 0.375, 'factor-detail': 0.7, 'skill-purchase': 0.7 };
const MARKER_COLOR = { 'factor-detail': BLUE };

/**
 * 기준점 배치(T04 화면비 전체 커버): 기준 9:16 정규화 좌표 (y, h)를 실제 화면 높이 H의 픽셀로.
 * 게임처럼 긴 화면에서는 UI를 위·아래로 벌리고 목록을 늘린다(폭 단위 거리 유지).
 * 9:16이면 예전 배치와 같다. anchor: top·bottom·center·fill
 */
export const BASE_ASPECT = 0.5625;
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
export function anchorX(x, w, ax, W, H) {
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

// ── 목록 내용 ───────────────────────────────────────────────────────────────

/** 보유 육성 카드 목록(5열) */
async function cardsContent(sharp, ids, W, seed) {
  const r = rng(seed);
  const tile = Math.round(0.157 * W);
  const cols = 5;
  const gap = Math.floor((W - cols * tile) / (cols + 1));
  const cellH = Math.round(tile * 1.38);
  const rows = Math.ceil(ids.length / cols);
  const img = image(W, rows * cellH + 60, PAPER);
  const layout = [];
  for (let i = 0; i < ids.length; i++) {
    const x = gap + (i % cols) * (tile + gap);
    const y = 30 + Math.floor(i / cols) * cellH;
    fill(img, x - 5, y - 5, tile + 10, tile + 10, [[200, 160, 60], [170, 170, 190], [210, 120, 200]][Math.floor(r() * 3)]);
    blit(img, await art(sharp, 'cards', ids[i], tile, tile), x, y);
    fill(img, x + 4, y + tile - 30, 58, 26, [40, 40, 50]);
    fill(img, x + 10, y + tile - 24, 18 + Math.floor(r() * 24), 14, [255, 255, 255]);
    const stars = 1 + Math.floor(r() * 5);
    for (let s = 0; s < stars; s++) star(img, x + 18 + s * 28, y + tile + 22, 11, GOLD);
    layout.push({ id: ids[i], x: x + tile / 2, y: y + tile / 2 });
  }
  return { img, layout };
}

/** SSR 서포트 목록(4열) + 돌파 마름모 4개 */
async function supportsContent(sharp, items, W, seed) {
  const r = rng(seed);
  const tile = Math.round(0.185 * W);
  const tileH = Math.round(tile * 1.3333);
  const cols = 4;
  const gap = Math.floor((W - cols * tile) / (cols + 1));
  const cellH = tileH + Math.round(tile * 0.42);
  const rows = Math.ceil(items.length / cols);
  const img = image(W, rows * cellH + 60, PAPER);
  const layout = [];
  const dr = Math.max(5, Math.round(tile * 0.065));
  for (let i = 0; i < items.length; i++) {
    const { id, limitBreak } = items[i];
    const x = gap + (i % cols) * (tile + gap);
    const y = 30 + Math.floor(i / cols) * cellH;
    fill(img, x - 4, y - 4, tile + 8, tileH + 8, [200, 160, 60]);
    blit(img, await art(sharp, 'supports', id, tile, tileH), x, y);
    // 레벨 배지(그림 위)
    fill(img, x + 6, y + 6, 70, 26, [40, 40, 50]);
    fill(img, x + 12, y + 12, 20 + Math.floor(r() * 30), 14, [255, 255, 255]);
    for (let d = 0; d < 4; d++)
      diamond(img, Math.round(x + (0.2 + d * 0.2) * tile), Math.round(y + 1.06 * tileH), dr, d < limitBreak ? LIT : UNLIT);
    layout.push({ id, limitBreak, x: x + tile / 2, y: y + tileH / 2 });
  }
  return { img, layout };
}

/** 인자 목록(2열 카드: 색 이름 띠 + 아래 가운데 별 3개) */
async function factorsContent(sharp, factors, W, seed) {
  void seed;
  const listX = Math.round(0.04 * W);
  const listW = Math.round(0.92 * W);
  const colW = listW / 2;
  const rowH = Math.round(colW * 0.3);
  const nameH = Math.round(colW * 0.161);
  const rows = Math.ceil(factors.length / 2);
  const img = image(W, rows * rowH + 40, PAPER);
  const layout = [];
  const texts = [];
  const font = Math.round(colW * 0.068);
  for (let i = 0; i < factors.length; i++) {
    const f = factors[i];
    const col = i % 2;
    const cx = listX + col * colW;
    const x = Math.round(cx + colW * 0.03);
    const w = Math.round(colW * 0.94);
    const y = 20 + Math.floor(i / 2) * rowH;
    fill(img, x - 2, y - 2, w + 4, rowH - 16, [200, 196, 186]);
    fill(img, x, y, w, nameH, FACTOR_COLORS[f.color]);
    fill(img, x, y + nameH, w, rowH - 20 - nameH, [245, 243, 236]);
    const starY = y + nameH + Math.round(colW * 0.045);
    for (let s = 0; s < 3; s++) star(img, Math.round(cx + colW / 2 + (s - 1) * colW * 0.072), starY, Math.round(colW * 0.024), s < f.stars ? GOLD : [200, 200, 205]);
    texts.push(
      `<text x="${Math.round(cx + colW * 0.15)}" y="${y + Math.round(nameH * 0.75)}" font-size="${font}" font-family="WenQuanYi Zen Hei, Noto Sans CJK KR, sans-serif" font-weight="bold" fill="${f.color === 'white' ? 'rgb(120,70,50)' : 'white'}">${esc(f.name)}</text>`,
    );
    layout.push({ ...f, x: cx + colW / 2, y: y + nameH / 2 });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}">${texts.join('')}</svg>`;
  const base = await sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), { raw: { width: img.width, height: img.height, channels: 4 } })
    .composite([{ input: Buffer.from(svg) }])
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { img: { width: img.width, height: img.height, data: new Uint8ClampedArray(base.data.buffer, base.data.byteOffset, base.data.length) }, layout };
}

// ── 프레임열 ────────────────────────────────────────────────────────────────

/** 목록 내용을 화면 창으로 잘라 한 프레임 */
function listFrame(kind, content, offset, W, H, seed) {
  const img = chrome(kind, W, H, seed);
  const { top, height: h } = listWindow(W, H);
  for (let y = 0; y < h; y++) {
    const sy = offset + y;
    if (sy < 0 || sy >= content.height) continue;
    img.data.set(content.data.subarray(sy * W * 4, (sy + 1) * W * 4), (top + y) * W * 4);
  }
  return img;
}

/** 0부터 끝까지 천천히 스크롤(멈춤 포함). step은 화면 높이 비율 */
export function scrollOffsets(contentH, windowH, { step = 0.12, pauses = 2, seed = 5 } = {}) {
  const r = rng(seed);
  const end = Math.max(0, contentH - windowH);
  const out = [0, 0];
  let o = 0;
  while (o < end) {
    o = Math.min(end, Math.round(o + windowH * step * (0.7 + r() * 0.6)));
    out.push(o);
    if (pauses && r() < 0.15) out.push(o);
  }
  out.push(end, end);
  return out;
}

/** 프레임 후처리: JPEG(영상 압축 흉내), 레터박스(에뮬레이터 가로 창) */
async function finish(sharp, img, o) {
  let out = img;
  if (o.letterbox) {
    // 게임 화면을 가로 창 높이에 맞춰 줄이고 가운데에 둔다(양옆 검은 여백)
    const LW = o.letterbox.width;
    const LH = o.letterbox.height;
    const gw = Math.round((img.width * LH) / img.height);
    const scaled = await raw(sharp, await sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), { raw: { width: img.width, height: img.height, channels: 4 } }).resize(gw, LH).png().toBuffer());
    out = image(LW, LH, [8, 8, 10]);
    blit(out, { width: scaled.width, height: scaled.height, data: scaled.data }, Math.round((LW - gw) / 2), 0);
    // 에뮬레이터 오른쪽 도구 막대(평평한 어두운 회색)
    fill(out, LW - 40, 0, 40, LH, [30, 30, 34]);
  }
  if (o.jpeg) out = await raw(sharp, await sharp(Buffer.from(out.data.buffer, out.data.byteOffset, out.data.length), { raw: { width: out.width, height: out.height, channels: 4 } }).jpeg({ quality: o.jpeg }).toBuffer());
  return out;
}

// ── 공개 데이터 ─────────────────────────────────────────────────────────────

const readJson = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));
export const BLUE_FACTORS = ['스피드', '스태미나', '파워', '근성', '지능'];
export const RED_FACTORS = ['잔디', '더트', '단거리', '마일', '중거리', '장거리', '도주', '선행', '선입', '추입'];

/** 인자 이름 사전(인식기 보정용): 청·적 + 스킬 이름 + 특수 인자 */
export function factorDictionary() {
  const skills = readJson('skills/index.json').items.filter((s) => s.localized).map((s) => s.name);
  const special = readJson('factor-catalog.json').items.map((f) => f.name);
  return [...new Set([...BLUE_FACTORS, ...RED_FACTORS, ...skills, ...special])];
}

function pick(arr, n, r) {
  const a = [...arr];
  const out = [];
  while (out.length < n && a.length) out.push(a.splice(Math.floor(r() * a.length), 1)[0]);
  return out;
}

/** SSR 서포트 한국어 이름·칭호(id → { name, title }). 칭호가 일본어뿐이면 null */
export function supportNames() {
  const out = new Map();
  for (const s of readJson('supports.json').items) {
    if (s.rarity !== 3) continue;
    const kr = s.title && /[가-힣]/.test(s.title) ? s.title : null;
    out.set(s.id, { name: s.name ?? s.nameJa ?? '', title: kr });
  }
  return out;
}

/**
 * 서포트 상세 한 프레임. item: { id, limitBreak, name, title }.
 * art: 'clean'(도감 그림) · 'degraded'(흐림 + 절반 가림: 그림 대조가 약해지는 경우) · 'none'(그림 없음: 템플릿에 없는 새 카드)
 */
export async function detailFrame(sharp, item, o) {
  const { W, H, post = {}, seed = 50, art: artMode = 'clean' } = o;
  const img = chrome('support-detail', W, H, seed);
  const [, H0] = anchorY(0, 1, 'top', W, H);
  const aw = Math.round(0.5 * W);
  const ah = Math.round(aw * 1.3333);
  const ax = Math.round(0.25 * W);
  const ay = Math.round(anchorY(0.14, 0.375, 'top', W, H)[0]);
  fill(img, ax - 6, ay - 6, aw + 12, ah + 12, [200, 160, 60]);
  if (artMode === 'none') {
    const r = rng(seed * 7 + 1);
    fill(img, ax, ay, aw, ah, [90, 110, 150]);
    for (let k = 0; k < 40; k++)
      fill(img, ax + r() * aw * 0.9, ay + r() * ah * 0.9, 10 + r() * aw * 0.2, 10 + r() * ah * 0.2, [r() * 255, r() * 255, r() * 255].map(Math.round));
  } else {
    let big = await art(sharp, 'supports', item.id, aw, ah);
    if (artMode === 'degraded') {
      big = await raw(sharp, await sharp(Buffer.from(big.data.buffer, big.data.byteOffset, big.data.length), { raw: { width: big.width, height: big.height, channels: 4 } }).blur(5).png().toBuffer());
      fill(big, 0, Math.round(big.height * 0.35), big.width, Math.round(big.height * 0.4), [230, 225, 215]);
    }
    blit(img, big, ax, ay);
  }
  for (let d = 0; d < 4; d++)
    diamond(img, Math.round(ax + (0.2 + d * 0.2) * aw), Math.round(ay + 1.06 * ah), Math.round(aw * 0.065), d < item.limitBreak ? LIT : UNLIT);
  fillA(img, 0.05, 0.6, 0.15, 0.2, 'center', [60, 60, 80]);
  fillA(img, 0.25, 0.66, 0.65, 0.2, 'center', [235, 232, 222]);
  // 칭호(작게)와 캐릭터 이름(크게): 프로필 regions.title·name 자리
  const texts = [];
  const line = (y, h, text, size, color) =>
    texts.push(`<text x="${Math.round(W / 2)}" y="${Math.round(y * H0 + h * H0 * 0.8)}" text-anchor="middle" font-size="${Math.round(size * H0)}" font-family="WenQuanYi Zen Hei, Noto Sans CJK KR, sans-serif" font-weight="bold" fill="${color}">${esc(text)}</text>`);
  if (item.title) line(0.086, 0.02, item.title, 0.016, 'rgb(110,90,70)');
  if (item.name) line(0.108, 0.026, item.name, 0.021, 'rgb(60,50,45)');
  let out = img;
  if (texts.length) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${texts.join('')}</svg>`;
    const b = await sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), { raw: { width: W, height: H, channels: 4 } })
      .composite([{ input: Buffer.from(svg) }])
      .raw()
      .toBuffer({ resolveWithObject: true });
    out = { width: W, height: H, data: new Uint8ClampedArray(b.data.buffer, b.data.byteOffset, b.data.length) };
  }
  return finish(sharp, out, post);
}

/** 시나리오별 정답 데이터(결정적) */
export function truthData(seed = 1) {
  const r = rng(seed);
  const cards = fs.readdirSync(path.join(ASSETS, 'cards')).map((f) => f.replace('.webp', '')).sort();
  const supportsAll = readJson('supports.json').items.filter((s) => s.rarity === 3).map((s) => s.id);
  const have = new Set(fs.readdirSync(path.join(ASSETS, 'supports')).map((f) => f.replace('.webp', '')));
  const ssr = supportsAll.filter((id) => have.has(id)).sort();
  const skills = readJson('skills/index.json').items;
  const white = skills.filter((s) => s.localized && s.factorEligible && s.rarity === 1).map((s) => s.name);
  const green = skills.filter((s) => s.localized && s.rarity === 5).map((s) => s.name).filter((n) => n.length <= 11);
  const factors = [];
  for (let i = 0; i < 24; i++) {
    const kind = i < 3 ? 'blue' : i < 6 ? 'red' : i < 8 ? 'green' : 'white';
    const pool = kind === 'blue' ? BLUE_FACTORS : kind === 'red' ? RED_FACTORS : kind === 'green' ? green : white;
    let name;
    do name = pool[Math.floor(r() * pool.length)];
    while (factors.some((f) => f.name === name) || name.length > 11);
    factors.push({ name, stars: 1 + Math.floor(r() * 3), color: kind });
  }
  return {
    cards: pick(cards, 40, r),
    supports: pick(ssr, 28, r).map((id, i) => ({ id, limitBreak: i % 5 })),
    factors,
  };
}

/**
 * 합성 녹화 시나리오. 각 시나리오: { name, kind, frames: (() => Promise<RGBA>)[], truth }
 * 프레임은 필요할 때 만든다(메모리 절약). size: { width, height } 게임 화면(기본 1080×1920).
 */
export async function captureScenarios(sharp, o = {}) {
  const W = o.width ?? 1080;
  const H = o.height ?? 1920;
  const t = truthData(o.seed ?? 1);
  const post = { jpeg: o.jpeg ?? 82, letterbox: o.letterbox };
  const windowH = listWindow(W, H).height;
  const make = (kind, content, offsets, seed) =>
    offsets.map((off, i) => () => finish(sharp, listFrame(kind, content, off, W, H, seed + i), post));

  const cards = await cardsContent(sharp, t.cards, W, 11);
  const supports = await supportsContent(sharp, t.supports, W, 12);
  const factors = await factorsContent(sharp, t.factors, W, 13);

  // 서포트 상세: 칭호·이름 + 큰 그림 + 돌파 + 어두운 정보 패널
  const names = supportNames();
  const detailItems = t.supports.slice(0, 6);
  const detailFrames = detailItems.map((s, i) => () =>
    detailFrame(sharp, { ...s, ...names.get(s.id) }, { W, H, post, seed: 50 + i }),
  );

  const otherFrames = ['skill-purchase', 'home', 'home'].map((kind, i) => async () => {
    const img = kind === 'home' ? image(W, H, [120 + i * 30, 170, 210]) : chrome(kind, W, H, 70 + i);
    const r = rng(80 + i);
    for (let k = 0; k < 30; k++) fill(img, r() * W, (0.1 + r() * 0.8) * H, 40 + r() * 200, 20 + r() * 80, [r() * 255, r() * 255, r() * 255].map(Math.round));
    return finish(sharp, img, post);
  });

  return [
    {
      name: 'owned-cards',
      kind: 'owned-cards',
      frames: make('owned-cards', cards.img, scrollOffsets(cards.img.height, windowH, { seed: 21 }), 100),
      truth: { cards: t.cards },
    },
    {
      name: 'support-list',
      kind: 'support-list',
      frames: make('support-list', supports.img, scrollOffsets(supports.img.height, windowH, { seed: 22 }), 200),
      truth: { supports: t.supports },
    },
    { name: 'support-detail', kind: 'support-detail', frames: detailFrames, truth: { supports: detailItems } },
    {
      name: 'factor-detail',
      kind: 'factor-detail',
      frames: make('factor-detail', factors.img, scrollOffsets(factors.img.height, windowH, { step: 0.08, seed: 23 }), 300),
      truth: { factors: t.factors },
    },
    { name: 'other', kind: 'other', frames: otherFrames, frameKinds: ['skill-purchase', 'other', 'other'], truth: {} },
  ];
}
