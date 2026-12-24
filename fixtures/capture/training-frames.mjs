/** 합성 육성 화면 그리기: HUD, 이벤트, 스킬 목록, 시작 확인 */
import { blit, blitWindow, fill, image } from '../shared/pixels.mjs';
import { rng } from '../shared/random.mjs';
import { art, overlaySvg } from '../shared/raster.mjs';
import { esc, FONT } from '../shared/svg.mjs';

const NAVY = [45, 70, 130];
const PINK = [235, 120, 160];
const YELLOW = [255, 232, 120];
const ORANGE = [245, 150, 50];
const DIM = [90, 100, 120];
const BUTTON = [205, 238, 195];
const PURPLE = [120, 90, 200];
const TEAL = [60, 170, 170];
const START_BG = [230, 236, 242];
const INK = 'rgb(45,45,55)';

const MOOD_TEXT = ['절부조', '부조', '보통', '호조', '절호조'];

/** 글자 { x, y(기준선), size, text, color? } 를 그린다(정규화 좌표) */
async function withText(sharp, img, texts) {
  const W = img.width;
  const H = img.height;
  return overlaySvg(
    sharp,
    img,
    texts.map(
      (t) =>
        `<text x="${Math.round(t.x * W)}" y="${Math.round(t.y * H)}" font-size="${Math.round(t.size * H)}" font-family="${FONT}" font-weight="bold" fill="${t.color ?? INK}">${esc(t.text)}</text>`,
    ),
  );
}

function header(img, seed) {
  const r = rng(seed);
  const { width: W, height: H } = img;
  fill(img, 0, 0, W, 0.05 * H, NAVY);
  fill(img, 0.8 * W, 0.015 * H, 0.05 * W + r() * 0.08 * W, 0.015 * H, [255, 255, 255]);
}

/** 육성 HUD(+ 힌트 문구) */
export async function hudFrame(sharp, W, H, t, seed, hint = null) {
  const r = rng(seed);
  const img = image(W, H, [150, 200, 235]);
  header(img, seed);
  fill(img, 0, 0.05 * H, W, 0.06 * H, [245, 245, 250]);
  // 체력 막대. 게임처럼 안쪽부터 흰 줄·어두운 줄·흰 바탕으로 두른다(인식기가 이 테두리로 막대 끝을 찾는다)
  const bar = { x: 0.1 * W, y: 0.12 * H, w: 0.6 * W, h: 0.02 * H };
  for (const [pad, color] of [
    [0.4, [255, 255, 255]],
    [0.2, [70, 70, 70]],
    [0.1, [255, 255, 255]],
  ]) {
    const d = Math.max(1, Math.round(bar.h * pad));
    fill(img, bar.x - d, bar.y - d, bar.w + 2 * d, bar.h + 2 * d, color);
  }
  fill(img, bar.x, bar.y, bar.w, bar.h, [115, 115, 115]);
  fill(img, bar.x, bar.y, bar.w * (t.energy / 100), bar.h, [90, 200, 90]);
  // 훈련 장면(잡음)
  for (let k = 0; k < 14; k++) fill(img, r() * W, (0.16 + r() * 0.55) * H, 40 + r() * 160, 20 + r() * 80, [100 + r() * 100, 150 + r() * 80, 120 + r() * 100].map(Math.round));
  fill(img, 0, 0.785 * H, W, 0.015 * H, PINK);
  fill(img, 0, 0.8 * H, W, 0.055 * H, [252, 252, 252]);
  for (let i = 0; i < 6; i++) fill(img, (0.02 + 0.16 * i) * W - 2, 0.805 * H, 2, 0.045 * H, [220, 220, 226]);
  fill(img, 0, 0.86 * H, W, 0.14 * H, [70, 90, 140]);
  const texts = [
    { x: 0.035, y: 0.09, size: 0.026, text: t.dateText },
    { x: 0.48, y: 0.09, size: 0.026, text: `${t.turnsLeft}턴` },
    { x: 0.72, y: 0.09, size: 0.026, text: MOOD_TEXT[t.mood] },
    ...t.stats.map((v, i) => ({ x: 0.04 + 0.16 * i, y: 0.84, size: 0.03, text: String(v) })),
    { x: 0.84, y: 0.84, size: 0.03, text: String(t.pt) },
  ];
  if (hint) {
    fill(img, 0.05 * W, 0.4 * H, 0.9 * W, 0.07 * H, YELLOW);
    texts.push({ x: 0.1, y: 0.448, size: 0.026, text: hint });
  }
  return withText(sharp, img, texts);
}

/** 이벤트 화면(제목 + 선택지) */
export async function eventFrame(sharp, W, H, ev, seed) {
  const img = image(W, H, DIM);
  header(img, seed);
  fill(img, 0, 0.05 * H, W, 0.06 * H, [245, 245, 250]);
  fill(img, 0.04 * W, 0.18 * H, 0.92 * W, 0.055 * H, [255, 250, 235]);
  fill(img, 0.04 * W, 0.18 * H, 0.03 * W, 0.055 * H, ORANGE);
  fill(img, 0.2 * W, 0.26 * H, 0.6 * W, 0.22 * H, [120, 130, 150]);
  const texts = [{ x: 0.1, y: 0.218, size: 0.026, text: ev.title }];
  ev.choices.forEach((c, i) => {
    fill(img, 0.1 * W, (0.52 + i * 0.075) * H, 0.8 * W, 0.058 * H, BUTTON);
    texts.push({ x: 0.13, y: 0.558 + i * 0.075, size: 0.024, text: c });
  });
  return withText(sharp, img, texts);
}

/** 스킬 화면 목록 내용(긴 그림) */
export async function skillsContent(sharp, W, H, rows) {
  const step = Math.round(0.1 * H);
  const img = image(W, rows.length * step + Math.round(0.03 * H), [240, 238, 250]);
  const texts = [];
  rows.forEach((row, i) => {
    const y = Math.round(0.01 * H) + i * step;
    fill(img, 0.04 * W, y, 0.92 * W, 0.085 * H, [255, 255, 255]);
    fill(img, 0.04 * W, y, 0.015 * W, 0.085 * H, PURPLE);
    texts.push({ y: (y + 0.04 * H) / H, x: 0.075, size: 0.026, text: row.name });
    if (row.hintLv) texts.push({ y: (y + 0.075 * H) / H, x: 0.075, size: 0.02, text: `힌트 Lv${row.hintLv}`, color: 'rgb(200,90,40)' });
    texts.push({ y: (y + 0.055 * H) / H, x: 0.77, size: 0.028, text: String(row.cost) });
  });
  // 글자는 화면 높이 기준 비율이라 내용 높이로 바꿔 그린다
  const H2 = img.height;
  return withText(
    sharp,
    img,
    texts.map((t) => ({ ...t, y: (t.y * H) / H2, size: (t.size * H) / H2 })),
  );
}

export function skillsFrame(W, H, content, offset, seed) {
  const img = image(W, H, [240, 238, 250]);
  header(img, seed);
  fill(img, 0, 0.05 * H, W, 0.035 * H, PURPLE);
  blitWindow(img, content, offset, Math.round(0.1 * H), Math.round(0.79 * H));
  fill(img, 0, 0.89 * H, W, 0.11 * H, [60, 50, 110]);
  return img;
}

/** 육성 시작 확인 화면 */
export async function startFrame(sharp, W, H, deck, seed) {
  const img = image(W, H, START_BG);
  header(img, seed);
  fill(img, 0, 0.05 * H, W, 0.035 * H, TEAL);
  const put = async (kind, id, nx, ny, nw, nh) => {
    const w = Math.round(nw * W);
    const h = Math.round(nh * H);
    fill(img, nx * W - 5, ny * H - 5, w + 10, h + 10, [200, 160, 60]);
    blit(img, await art(sharp, kind, id, w, h), Math.round(nx * W), Math.round(ny * H));
  };
  await put('cards', deck.trainee, 0.32, 0.11, 0.36, 0.2025);
  for (let i = 0; i < 6; i++) await put('supports', deck.supports[i], [0.06, 0.375, 0.69][i % 3], [0.36, 0.57][Math.floor(i / 3)], 0.25, 0.1875);
  await put('cards', deck.parents[0], 0.25, 0.8, 0.16, 0.09);
  await put('cards', deck.parents[1], 0.59, 0.8, 0.16, 0.09);
  return img;
}
