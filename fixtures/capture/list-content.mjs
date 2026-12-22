/** 스크롤 목록 화면의 내용(긴 그림)과 정답 위치. 화면 창으로 자르는 일은 frames.mjs가 한다 */
import { blit, diamond, fill, image, star } from '../shared/pixels.mjs';
import { rng } from '../shared/random.mjs';
import { art, overlaySvg } from '../shared/raster.mjs';
import { esc, FONT } from '../shared/svg.mjs';
import { PAPER } from './layout.mjs';

export const LIT = [250, 200, 50];
export const UNLIT = [150, 150, 165];
const GOLD = [240, 190, 40];

const FACTOR_COLORS = {
  blue: [70, 130, 210],
  red: [215, 80, 110],
  green: [90, 175, 95],
  white: [240, 238, 232],
};

/** 보유 육성 카드 목록(5열) */
export async function cardsContent(sharp, ids, W, seed) {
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
export async function supportsContent(sharp, items, W, seed) {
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
export async function factorsContent(sharp, factors, W) {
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
      `<text x="${Math.round(cx + colW * 0.15)}" y="${y + Math.round(nameH * 0.75)}" font-size="${font}" font-family="${FONT}" font-weight="bold" fill="${f.color === 'white' ? 'rgb(120,70,50)' : 'white'}">${esc(f.name)}</text>`,
    );
    layout.push({ ...f, x: cx + colW / 2, y: y + nameH / 2 });
  }
  return { img: await overlaySvg(sharp, img, texts), layout };
}
