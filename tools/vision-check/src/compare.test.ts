/**
 * T03 완료 기준 1·4: 현행 엔진 기준값(fixtures/golden/vision-*.json, tools/golden/src/vision.mjs)과 새 엔진 비교.
 * - 보유 대조: 같은 합성 스크린샷에서 정답 후보 수가 현행 이상이어야 한다.
 * - 이어붙이기: 현행이 성공한 경우 순서·잘라 낸 높이·출력 크기가 같아야 한다.
 * 전체 시나리오는 오래 걸려(장당 수 초) 기본은 첫 시나리오만 돈다. 전부: VISION_COMPARE=1 pnpm test tools/vision-check
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createPhotoMatcher, planStitch, type OpenCv } from '@uma/vision';
import { collectionScreenshot, scoreOwnership } from '../../../fixtures/vision/collection.mjs';
import { stitchScenarios } from '../../../fixtures/vision/synth.mjs';
import { loadCvForTest, readTemplatesForTest } from './support.ts';

// 합성 사진 여러 장을 실제로 이어 붙여 한가할 때도 3~4초가 걸린다. 전체 시험을 함께 돌리면 기본 5초를 넘는다.
vi.setConfig({ testTimeout: 60_000 });

const GOLDEN = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../fixtures/golden',
);
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(GOLDEN, f), 'utf8'));
const ALL = !!process.env.VISION_COMPARE;

interface OwnershipCase {
  scenario: {
    name: string;
    kind: 'cards' | 'supports';
    ids: string[];
    seed: number;
    jpeg?: number;
    tile?: number;
  };
  score: { truth: number; top: number; any: number; extra: number };
}

let cv: OpenCv;
beforeAll(async () => {
  cv = (await loadCvForTest()).cv;
}, 60_000);

describe('보유 대조: 현행 대비', () => {
  const golden = read('vision-ownership.json') as { cases: OwnershipCase[] };
  const cases = ALL ? golden.cases : golden.cases.slice(0, 1);
  const templates = {
    cards: readTemplatesForTest('cards'),
    supports: readTemplatesForTest('supports'),
  };
  const matcher = () => createPhotoMatcher(cv);
  const m = { current: null as ReturnType<typeof createPhotoMatcher> | null };

  for (const c of cases) {
    it(`${c.scenario.name}: 정답 후보가 현행 이상`, async () => {
      const shot = await collectionScreenshot(sharp, c.scenario);
      m.current ??= matcher();
      const t0 = Date.now();
      const r = await m.current.match(shot, templates[c.scenario.kind]);
      const ms = Date.now() - t0;
      const groups = r.groups.map((g) => ({ x: g.x, y: g.y, ids: g.hits.map((h) => h.id) }));
      const s = scoreOwnership(groups, shot.layout);
      if (ALL)
        console.warn(
          `| ${c.scenario.name} | ${s.truth} | ${c.score.top} / ${c.score.any} / ${c.score.extra} | ${s.top} / ${s.any} / ${s.extra} | ${ms}ms |`,
        );
      expect(s.top).toBeGreaterThanOrEqual(c.score.top);
      expect(s.any).toBeGreaterThanOrEqual(c.score.any);
      expect(s.extra).toBeLessThanOrEqual(c.score.extra);
    }, 120_000);
  }
});

describe('이어붙이기: 현행 대비', () => {
  const golden = read('vision-stitch.json') as {
    cases: {
      name: string;
      plan:
        | {
            ok: true;
            order: number[];
            duplicates: unknown[];
            cuts: number[];
            width: number;
            height: number;
          }
        | { ok: false };
    }[];
  };
  for (const sc of stitchScenarios()) {
    const g = golden.cases.find((c) => c.name === sc.name)!;
    it(`${sc.name}: 현행과 같은 합성(또는 현행 실패 시 올바른 합성)`, () => {
      const inputs = sc.order.map((i) => ({ image: sc.fx.screens[i]!, crop: sc.fx.crop }));
      const r = planStitch(inputs);
      if (g.plan.ok) {
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.order).toEqual(g.plan.order);
        expect(r.duplicates).toEqual(g.plan.duplicates);
        expect(r.seams.map((s) => s.cut)).toEqual(g.plan.cuts);
        expect([r.width, r.height]).toEqual([g.plan.width, g.plan.height]);
      } else if (r.ok) {
        // 현행이 못 이은 경우: 새 엔진이 이었다면 정답이어야 한다
        expect(r.height).toBe(sc.fx.expectedHeight);
      }
    });
  }
});
