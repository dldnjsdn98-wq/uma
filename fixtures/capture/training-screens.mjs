/**
 * 육성 도우미(T15) 측정용 **합성 육성 녹화**. 실제 게임 화면이 아니다.
 * 저장소의 도감 이미지·공개 데이터(서포트 이벤트·스킬 이름)로 육성 시작 확인 → 턴마다 HUD → 이벤트 → 힌트 문구 →
 * 스킬 화면(스크롤)을 흉내 낸 프레임열을 만든다(개인정보 없음, 결정적).
 * 레이아웃은 packages/capture/profiles/default.json의 training-* 초안과 맞춘다. sharp는 호출하는 쪽이 넘긴다.
 */
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from '../vision/synth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ASSETS = path.join(ROOT, 'packages/assets/images');
const DATA = path.join(ROOT, 'packages/data/generated');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));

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
const FONT = 'WenQuanYi Zen Hei, Noto Sans CJK KR, sans-serif';

export const MOOD_TEXT = ['절부조', '부조', '보통', '호조', '절호조'];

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
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) img.data.set(rgb, (yy * img.width + xx) * 4);
}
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
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sharpRaw = (sharp, img) =>
  sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), { raw: { width: img.width, height: img.height, channels: 4 } });

/** 글자 { x, y(기준선), size, text, color? } 를 그린다(정규화 좌표) */
async function withText(sharp, img, texts) {
  const W = img.width;
  const H = img.height;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${texts
    .map(
      (t) =>
        `<text x="${Math.round(t.x * W)}" y="${Math.round(t.y * H)}" font-size="${Math.round(t.size * H)}" font-family="${FONT}" font-weight="bold" fill="${t.color ?? INK}">${esc(t.text)}</text>`,
    )
    .join('')}</svg>`;
  const out = await sharpRaw(sharp, img).composite([{ input: Buffer.from(svg) }]).raw().toBuffer({ resolveWithObject: true });
  return { width: W, height: H, data: new Uint8ClampedArray(out.data.buffer, out.data.byteOffset, out.data.length) };
}
async function jpeg(sharp, img, q) {
  return q ? raw(sharp, await sharpRaw(sharp, img).jpeg({ quality: q }).toBuffer()) : img;
}

function header(img, seed) {
  const r = rng(seed);
  const { width: W, height: H } = img;
  fill(img, 0, 0, W, 0.05 * H, NAVY);
  fill(img, 0.8 * W, 0.015 * H, 0.05 * W + r() * 0.08 * W, 0.015 * H, [255, 255, 255]);
}

// ── 화면 ────────────────────────────────────────────────────────────────────

/** 육성 HUD(+ 힌트 문구) */
async function hudFrame(sharp, W, H, t, seed, hint = null) {
  const r = rng(seed);
  const img = image(W, H, [150, 200, 235]);
  header(img, seed);
  fill(img, 0, 0.05 * H, W, 0.06 * H, [245, 245, 250]);
  // 체력 막대
  fill(img, 0.1 * W, 0.12 * H, 0.6 * W, 0.02 * H, [175, 175, 180]);
  fill(img, 0.1 * W, 0.12 * H, 0.6 * W * (t.energy / 100), 0.02 * H, [90, 200, 90]);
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
async function eventFrame(sharp, W, H, ev, seed) {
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
async function skillsContent(sharp, W, H, rows) {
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

function skillsFrame(W, H, content, offset, seed) {
  const img = image(W, H, [240, 238, 250]);
  header(img, seed);
  fill(img, 0, 0.05 * H, W, 0.035 * H, PURPLE);
  const top = Math.round(0.1 * H);
  const h = Math.round(0.79 * H);
  for (let y = 0; y < h; y++) {
    const sy = offset + y;
    if (sy < 0 || sy >= content.height) continue;
    img.data.set(content.data.subarray(sy * W * 4, (sy + 1) * W * 4), (top + y) * W * 4);
  }
  fill(img, 0, 0.89 * H, W, 0.11 * H, [60, 50, 110]);
  return img;
}

/** 육성 시작 확인 화면 */
async function startFrame(sharp, W, H, deck, seed) {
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

// ── 시나리오 데이터 ─────────────────────────────────────────────────────────

/** 덱·이벤트·힌트 정답(공개 데이터에서 결정적으로 고름) */
export function trainingTruth(seed = 3) {
  const r = rng(seed);
  const skills = new Map(readJson('skills/index.json').items.map((s) => [s.id, s]));
  const supports = readJson('supports.json').items.filter(
    (s) => s.rarity === 3 && fs.existsSync(path.join(ASSETS, 'supports', `${s.id}.webp`)) && fs.existsSync(path.join(DATA, 'events/support', `${s.id}.json`)),
  );
  const cards = readJson('cards.json').items.filter(
    (c) => fs.existsSync(path.join(ASSETS, 'cards', `${c.id}.webp`)) && fs.existsSync(path.join(DATA, 'events/chara', `${c.id}.json`)),
  );
  const hintEvents = (file) =>
    file.items.filter((e) => {
      const c = e.choices[0];
      const h = c?.outcomes[0]?.rewards.find((x) => x.type === 'skillHint' && x.skillId && skills.get(x.skillId)?.localized);
      return h && e.nameKo.length >= 6 && c.label;
    });
  const pickSupports = [];
  const used = new Set();
  while (pickSupports.length < 6) {
    const s = supports[Math.floor(r() * supports.length)];
    if (used.has(s.characterId)) continue;
    const file = readJson(`events/support/${s.id}.json`);
    if (hintEvents(file).length < 1) continue;
    used.add(s.characterId);
    pickSupports.push({ s, file });
  }
  const trainee = cards[Math.floor(r() * cards.length)];
  const parents = [0, 1].map(() => cards[Math.floor(r() * cards.length)].id);
  const events = [];
  for (const { s, file } of pickSupports) {
    const e = hintEvents(file)[0];
    const c = e.choices[0];
    const h = c.outcomes[0].rewards.find((x) => x.type === 'skillHint' && x.skillId && skills.get(x.skillId)?.localized);
    events.push({
      id: e.id,
      supportId: s.id,
      title: e.nameKo,
      choices: e.choices.filter((x) => x.label).slice(0, 3).map((x) => x.label),
      hint: { skillId: h.skillId, name: skills.get(h.skillId).name, lv: h.hintLv ?? 1 },
    });
  }
  return {
    deck: { trainee: trainee.id, supports: pickSupports.map((p) => p.s.id), parents },
    events,
    skills,
  };
}

const YEARS = ['주니어급', '클래식급', '시니어급'];
const dateOf = (turn) => {
  const y = Math.floor((turn - 1) / 24);
  const m = Math.floor(((turn - 1) % 24) / 2) + 1;
  return `${YEARS[y]} ${m}월 ${(turn - 1) % 2 ? '후반' : '전반'}`;
};

/**
 * 합성 육성 녹화 하나: 시작 화면 → 턴(HUD 2장, 짝수 턴은 이벤트 3장 + 힌트 2장) → 스킬 화면 스크롤.
 * frameKinds(정답 화면 종류)와 truth를 함께 준다.
 */
export async function trainingScenario(sharp, o = {}) {
  const W = o.width ?? 1080;
  const H = o.height ?? 1920;
  const q = o.jpeg ?? 82;
  const t = trainingTruth(o.seed ?? 3);
  const r = rng(o.seed ?? 3);
  const frames = [];
  const kinds = [];
  const push = (kind, make) => {
    kinds.push(kind);
    frames.push(async () => jpeg(sharp, await make(), q));
  };
  for (let i = 0; i < 3; i++) push('training-start', () => startFrame(sharp, W, H, t.deck, 10 + i));

  const turns = [];
  const stats = [92, 88, 85, 80, 90];
  let pt = 120;
  const hints = {};
  let ev = 0;
  for (let k = 0; k < 12; k++) {
    const turn = 13 + k;
    const turnTruth = { turn, dateText: dateOf(turn), turnsLeft: 72 - turn, stats: [...stats], pt, mood: Math.floor(r() * 5), energy: 30 + Math.floor(r() * 7) * 10 };
    turns.push(turnTruth);
    push('training-hud', () => hudFrame(sharp, W, H, turnTruth, 100 + k * 3));
    push('training-hud', () => hudFrame(sharp, W, H, turnTruth, 101 + k * 3));
    if (k % 2 === 1 && ev < t.events.length) {
      const e = t.events[ev++];
      for (let f = 0; f < 3; f++) push('training-event', () => eventFrame(sharp, W, H, e, 300 + k * 5 + f));
      hints[e.hint.skillId] = Math.min(5, (hints[e.hint.skillId] ?? 0) + e.hint.lv);
      const text = e.hint.lv > 1 ? `${e.hint.name} 힌트 LV+${e.hint.lv}` : `${e.hint.name}의 힌트 Lv이 올랐다!`;
      for (let f = 0; f < 2; f++) push('training-hint', () => hudFrame(sharp, W, H, turnTruth, 500 + k * 3 + f, text));
    }
    // 다음 턴: 한 스탯 훈련
    const s = Math.floor(r() * 5);
    stats[s] += 10 + Math.floor(r() * 15);
    stats[(s + 1) % 5] += Math.floor(r() * 6);
    pt += 10 + Math.floor(r() * 20);
  }

  // 스킬 화면: 힌트 받은 스킬 + 다른 스킬 몇 개
  const extra = [...t.skills.values()].filter((s) => s.localized && s.cost && !hints[s.id] && s.name.length >= 3).slice(40, 46);
  const skillRows = [
    ...Object.entries(hints).map(([id, lv]) => ({ id, name: t.skills.get(id).name, hintLv: lv, cost: t.skills.get(id).cost ?? 180 })),
    ...extra.map((s) => ({ id: s.id, name: s.name, hintLv: 0, cost: s.cost })),
  ];
  const content = await skillsContent(sharp, W, H, skillRows);
  const windowH = Math.round(0.79 * H);
  const end = Math.max(0, content.height - windowH);
  const offsets = [0, 0];
  for (let o2 = 0; o2 < end; ) {
    o2 = Math.min(end, o2 + Math.round(windowH * 0.1 * (0.7 + r() * 0.6)));
    offsets.push(o2);
  }
  offsets.push(end, end);
  offsets.forEach((off, i) => push('training-skills', async () => skillsFrame(W, H, content, off, 700 + i)));

  return {
    name: 'training',
    frames,
    frameKinds: kinds,
    truth: { deck: t.deck, turns, events: t.events, hints, skillRows },
  };
}
