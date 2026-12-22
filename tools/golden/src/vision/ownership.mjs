/** 보유 목록 대조: legacy/dist/ownership-worker.js(OpenCV.js ORB)를 vm에서 그대로 실행한다 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { pick, rng } from '../../../../fixtures/shared/random.mjs';
import { collectionScreenshot, scoreOwnership } from '../../../../fixtures/vision/collection.mjs';
import { data, LEGACY, REPO } from '../lib/legacy.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

/** 템플릿·이미지가 모두 있는 id 중에서 고른다. 같은 캐릭터 다른 의상(경쟁 후보)을 일부러 섞는다. */
function ownershipScenarios() {
  const catalog = data('catalog.json');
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
  const templates = data('vision-templates.json');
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

/** 합성 보유 목록 5장의 대조 결과와 정답 수 */
export async function ownershipCases() {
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
  return {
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
