/**
 * 사진 보유 등록(IMP-01)을 실기기 프레임(갤럭시 폴드, fixtures/capture/fold, 사용자 승인)으로 검사한다.
 * 정답: fixtures/golden/vision-fold-photo.json(합의 + 프레임 확인, 만든 방법은 파일 meta).
 * 사진 등록과 같은 경로: 원본 → photoMatchPlan(게임 열 폭 기준 배율) → (육성 우마무스메) 미해방 띠 아래 제외 → ORB 대조.
 * 기본은 펼친 화면 보유 말 1장만 돈다(장당 수십 초). 전부와 예전 방식(1배) 비교표: VISION_FOLD=1
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createOrbMatcher,
  cutAboveUnreleased,
  photoMatchPlan,
  resizeRgba,
  type OpenCv,
} from '@uma/vision';
import { loadCvForTest, readTemplatesForTest } from './support.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'fixtures/capture/fold');
const ALL = !!process.env.VISION_FOLD;

interface FrameTruth {
  kind: 'cards' | 'supports';
  full: string[];
  partial: string[];
  /** id를 못 정한 보유 칸 수(놓친 것으로 센다) */
  unknown: number;
  /** 지금 방식(게임 열 폭 기준)에서 기대값: 정답 수 이상, 오탐 이하 */
  expect: { found: number; extra: number };
}
const golden = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'fixtures/golden/vision-fold-photo.json'), 'utf8'),
) as { frames: Record<string, FrameTruth> };

let cv: OpenCv;
beforeAll(async () => {
  cv = (await loadCvForTest()).cv;
}, 60_000);

async function load(name: string) {
  const { data, info } = await sharp(path.join(DIR, `${name}.jpg`))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** 대조 → 정답 채점(id 기준: 사진 등록 검토 목록도 id로 중복을 뺀다) */
async function score(name: string, t: FrameTruth, mode: 'plan' | 'legacy') {
  const img = await load(name);
  const plan = photoMatchPlan(img.width, img.height);
  let input = mode === 'plan' && plan.scale !== 1 ? resizeRgba(img, plan.width, plan.height) : img;
  // 사진 등록과 같이: 육성 우마무스메는 미해방 띠 아래를 뺀다
  if (mode === 'plan' && t.kind === 'cards')
    input = cutAboveUnreleased(input, plan.gameWidth).image;
  const t0 = Date.now();
  const r = await createOrbMatcher(cv).match(
    input,
    readTemplatesForTest(t.kind),
    mode === 'plan' ? { params: plan.params } : {},
  );
  const ms = Date.now() - t0;
  const full = new Set(t.full);
  const known = new Set([...t.full, ...t.partial]);
  const tops = new Set(r.groups.map((g) => g.hits[0]!.id));
  const any = new Set(r.groups.flatMap((g) => g.hits.map((h) => h.id)));
  return {
    truth: t.full.length + t.unknown,
    found: [...full].filter((id) => tops.has(id)).length,
    any: [...full].filter((id) => any.has(id)).length,
    extra: [...tops].filter((id) => !known.has(id)).length,
    ms,
  };
}

const names = Object.keys(golden.frames);
const run = ALL ? names : ['unfold_owned_01'];

describe.skipIf(!fs.existsSync(DIR))('사진 보유 등록: 실기기 프레임(갤럭시 폴드)', () => {
  for (const name of run) {
    const t = golden.frames[name]!;
    it(`${name}: 정답 ${t.expect.found}/${t.full.length + t.unknown} 이상, 오탐 ${t.expect.extra} 이하`, async () => {
      const s = await score(name, t, 'plan');
      if (ALL) {
        const old = await score(name, t, 'legacy');
        console.warn(
          `| ${name} | ${s.truth} | ${old.found} / ${old.any} / ${old.extra} · ${(old.ms / 1000).toFixed(0)}s | ${s.found} / ${s.any} / ${s.extra} · ${(s.ms / 1000).toFixed(0)}s |`,
        );
      }
      expect(s.found).toBeGreaterThanOrEqual(t.expect.found);
      expect(s.extra).toBeLessThanOrEqual(t.expect.extra);
    }, 300_000);
  }
});
