/**
 * 비전 엔진 회귀 기준값(T03 완료 기준 1·4). 현행 엔진을 그대로 돌려 결과를 fixtures/golden에 둔다.
 *
 *   node tools/golden/src/vision.mjs           # 생성
 *   node tools/golden/src/vision.mjs --check   # 다시 계산해 비교
 *
 * 1) vision-ownership.json — legacy/dist/ownership-worker.js(OpenCV.js ORB)를 vm에서 실행.
 *    입력: fixtures/vision/collection.mjs의 합성 보유 목록(도감 이미지 격자, 개인정보 없음) + legacy 템플릿(vision-templates.json)
 * 2) vision-stitch.json — legacy/dist/receipt-matcher.js + receipts.js 합성 공식(아래 legacyPlan에 옮김)
 *    입력: fixtures/vision/synth.mjs의 합성 영수증 스크롤 화면
 *
 * 새 엔진과의 비교는 tools/vision-check의 테스트가 한다(같은 입력을 다시 만든다).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectionScreenshot, scoreOwnership } from '../../../fixtures/vision/collection.mjs';
import { rng, stitchScenarios } from '../../../fixtures/vision/synth.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '../../..');
const LEGACY = path.join(REPO, 'legacy/dist');
const OUT = path.join(REPO, 'fixtures/golden');
const check = process.argv.includes('--check');
const require = createRequire(import.meta.url);
const sharp = require('sharp');

// ── 합성 보유 목록 시나리오 ──────────────────────────────
/** 템플릿·이미지가 모두 있는 id 중에서 고른다. 같은 캐릭터 다른 의상(경쟁 후보)을 일부러 섞는다. */
export function ownershipScenarios() {
  const catalog = JSON.parse(fs.readFileSync(path.join(LEGACY, 'data/catalog.json'), 'utf8'));
  const has = (kind, id) =>
    fs.existsSync(path.join(REPO, 'packages/assets/images', kind, `${id}.webp`));
  const cards = catalog.cards
    .map((c) => String(c.id))
    .filter((id) => has('cards', id))
    .sort();
  const supports = catalog.supports
    .filter((s) => s.rarity === 3)
    .map((s) => String(s.id))
    .filter((id) => has('supports', id))
    .sort();
  const pick = (r, list, n) => {
    const copy = [...list];
    const out = [];
    while (out.length < n && copy.length)
      out.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
    return out;
  };
  const r = rng(2026);
  return [
    { name: 'cards-a', kind: 'cards', ids: pick(r, cards, 15), seed: 1, jpeg: 88 },
    { name: 'cards-b', kind: 'cards', ids: pick(r, cards, 15), seed: 2, jpeg: 80 },
    { name: 'cards-c-small', kind: 'cards', ids: pick(r, cards, 20), seed: 3, tile: 130, jpeg: 85 },
    { name: 'supports-a', kind: 'supports', ids: pick(r, supports, 10), seed: 4, jpeg: 88 },
    {
      name: 'supports-b-small',
      kind: 'supports',
      ids: pick(r, supports, 15),
      seed: 5,
      tile: 140,
      jpeg: 80,
    },
  ];
}

/** legacy ownership-worker.js를 Node vm에서 실행한다(importScripts·fetch·postMessage 흉내) */
async function legacyOwnershipEngine() {
  const cvPromise = require('@techstark/opencv-js'); // 5.0: Promise → 모듈(현행 vendor/opencv.js와 같은 빌드)
  const templates = JSON.parse(
    fs.readFileSync(path.join(LEGACY, 'data/vision-templates.json'), 'utf8'),
  );
  let onDone = null;
  const ctx = {
    cv: cvPromise,
    importScripts: () => undefined,
    fetch: async () => ({ ok: true, json: async () => templates }),
    atob,
    Uint8Array,
    Math,
    postMessage: (m) => {
      if (m.type === 'done' || m.type === 'error') onDone?.(m);
    },
    console,
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY, 'ownership-worker.js'), 'utf8'), ctx);
  return (kind, image) =>
    new Promise((resolve, reject) => {
      onDone = (m) => (m.type === 'done' ? resolve(m.groups) : reject(new Error(m.message)));
      ctx.self.onmessage({ data: { kind, image } });
    });
}

// ── 영수증 ───────────────────────────────────────────────
/** legacy receipts.js의 sample(): 자른 영역을 폭 width로 리샘플한 회색조(캔버스 대신 면적 평균) */
function legacySample(img, crop, width) {
  const sy = Math.round((img.height * crop.top) / 100);
  const sh = Math.round((img.height * (100 - crop.top - crop.bottom)) / 100);
  const sx = Math.round((img.width * crop.left) / 100);
  const sw = Math.round((img.width * (100 - crop.left - crop.right)) / 100);
  const h = Math.round((sh * width) / sw);
  const data = new Uint8Array(width * h);
  const fx = sw / width;
  const fy = sh / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < width; x++) {
      let acc = 0;
      let wsum = 0;
      const x0 = x * fx;
      const x1 = x0 + fx;
      const y0 = y * fy;
      const y1 = y0 + fy;
      for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
        const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
        if (wy <= 0) continue;
        for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
          const wx = Math.min(xx + 1, x1) - Math.max(xx, x0);
          if (wx <= 0) continue;
          const o = ((sy + yy) * img.width + sx + xx) * 4;
          acc +=
            (img.data[o] * 0.299 + img.data[o + 1] * 0.587 + img.data[o + 2] * 0.114) * wx * wy;
          wsum += wx * wy;
        }
      }
      data[y * width + x] = Math.round(acc / wsum);
    }
  return { width, height: h, data, sy, sh, sx, sw };
}

/** receipts.js의 "겹침 검사 후 이어붙이기" 계산부(그리기 제외) */
async function legacyPlan(images, crop) {
  const { checkSequencePair, matchOverlap, orderScreens } = await import(
    pathToFileURL(path.join(LEGACY, 'receipt-matcher.js')).href
  );
  let samples = images.map((img) => legacySample(img, crop, 640));
  const ordered = orderScreens(samples);
  if (!ordered.ok) return { ok: false, reason: ordered.reason };
  const imgs = ordered.order.map((i) => images[i]);
  samples = ordered.order.map((i) => samples[i]);
  const cuts = [];
  for (let i = 1; i < samples.length; i++) {
    const match = checkSequencePair(samples[i - 1], samples[i]);
    if (!match.ok) return { ok: false, reason: match.reason };
    const wa = samples[i - 1].sw;
    const na = legacySample(imgs[i - 1], crop, wa);
    const nb = legacySample(imgs[i], crop, wa);
    const center = (match.shift * wa) / 640;
    const precise = matchOverlap(na, nb, {
      min: Math.max(24, Math.floor(center) - 5),
      max: Math.ceil(center) + 5,
    });
    if (!precise.ok) return { ok: false, reason: 'precise' };
    cuts.push((precise.overlap / nb.height) * nb.sh);
  }
  const preserve = imgs.every((m) => m.width === imgs[0].width);
  const width = Math.min(1080, preserve ? imgs[0].width : Math.min(...samples.map((s) => s.sw)));
  const strips = samples.map((s, i) => ({
    sy: s.sy + (i ? cuts[i - 1] : 0),
    sh: s.sh - (i ? cuts[i - 1] : 0),
  }));
  const heights = strips.map((s, i) =>
    Math.round((s.sh * width) / (preserve ? imgs[i].width : samples[i].sw)),
  );
  const top = preserve ? (samples[0].sy * width) / imgs[0].width : 0;
  const last = samples.at(-1);
  const bottom = preserve
    ? ((imgs.at(-1).height - last.sy - last.sh) * width) / imgs.at(-1).width
    : 0;
  const height = Math.round(top + bottom + heights.reduce((a, b) => a + b, 0));
  const scale = Math.min(1, 16000 / height, Math.sqrt(24000000 / (width * height)));
  return {
    ok: true,
    order: ordered.order,
    duplicates: ordered.duplicates,
    cuts: cuts.map((c) => Math.round(c)),
    preserve,
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

// ── 실행 ─────────────────────────────────────────────────
const outputs = {};
{
  const run = await legacyOwnershipEngine();
  const cases = [];
  for (const s of ownershipScenarios()) {
    const shot = await collectionScreenshot(sharp, s);
    const t0 = Date.now();
    const groups = await run(s.kind, { width: shot.width, height: shot.height, data: shot.data });
    const ms = Date.now() - t0;
    const compact = groups.map((g) => ({
      x: Math.round(g[0].x),
      y: Math.round(g[0].y),
      ids: g.map((h) => h.id),
      counts: g.map((h) => h.count),
    }));
    const score = scoreOwnership(compact, shot.layout);
    console.log(
      `legacy ${s.name}: ${score.top}/${score.truth} top, ${score.any} any, extra ${score.extra} (${ms}ms)`,
    );
    cases.push({ scenario: s, layout: shot.layout, groups: compact, score });
  }
  outputs['vision-ownership.json'] = {
    meta: {
      name: 'vision-ownership',
      generatedBy: 'tools/golden/src/vision.mjs',
      engine:
        'legacy/dist/ownership-worker.js + data/vision-templates.json, @techstark/opencv-js 5.0.0-release.1',
      inputs: 'fixtures/vision/collection.mjs (도감 이미지 격자 합성, 개인정보 없음)',
    },
    cases,
  };
}
{
  const cases = [];
  for (const s of stitchScenarios()) {
    const images = s.order.map((i) => s.fx.screens[i]);
    const plan = await legacyPlan(images, s.fx.crop);
    console.log(`legacy stitch ${s.name}: ${JSON.stringify(plan)}`);
    cases.push({ name: s.name, order: s.order, plan });
  }
  outputs['vision-stitch.json'] = {
    meta: {
      name: 'vision-stitch',
      generatedBy: 'tools/golden/src/vision.mjs',
      engine: 'legacy/dist/receipt-matcher.js + receipts.js 합성 공식(샘플링은 면적 평균으로 대체)',
      inputs: 'fixtures/vision/synth.mjs',
    },
    cases,
  };
}
let diffs = 0;
for (const [file, value] of Object.entries(outputs)) {
  const abs = path.join(OUT, file);
  const text = `${JSON.stringify(value, null, 1)}\n`;
  if (check) {
    const old = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
    if (old !== text) {
      diffs++;
      console.error(`golden check: ${file} 달라짐`);
    }
  } else fs.writeFileSync(abs, text);
}
if (check && diffs) process.exit(1);
