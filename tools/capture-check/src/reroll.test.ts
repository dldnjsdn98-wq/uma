/**
 * 재획득 `인자선택` 화면(FAC-11) 실기기 캡처(폴드 접은 화면, fixtures/capture/fold/fold_reroll_*, 720 폭)를
 * 앱 기본 프로필로 읽어 정답(reroll-truth.json, 캡처를 보고 옮겨 적음)과 견준다.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { loadScreenProfiles, type RecognitionEvent } from '@uma/capture';
import { buildFactorCatalog, normalizeFactorName } from '@uma/domain/factors';
import type { FactorColor, NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, regionSignature, signatureMaxDiff } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT, runFrames } from './harness.ts';
import { FOLD_REROLL, reframe } from './reframe.ts';

const DIR = path.join(ROOT, 'fixtures/capture/fold');
const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
interface TruthRow {
  name: string;
  stars: number;
  color?: FactorColor;
}
const truth = json('fixtures/capture/fold/reroll-truth.json') as {
  rounds: Record<string, TruthRow[]>;
  frames: Record<string, { round: number; first: number; last: number }>;
  none: string[];
};
const factorNames = buildFactorCatalog({
  skills: json('packages/data/generated/skills/index.json').items,
  details: json('packages/data/generated/factor-details.json').items,
  catalog: json('packages/data/generated/factor-catalog.json'),
}).names();
const profiles = loadScreenProfiles();
/** 접은 화면 안전 영역(상단 인셋 제외). 이 화면은 전체 기준이라 이것이 이기면 안 된다 */
const areaCandidates: NormRect[] = [[0, 101 / 2520, 1, 1 - 101 / 2520]];

async function load(name: string) {
  const { data, info } = await sharp(path.join(DIR, `${name}.jpg`))
    .resize({ width: 720 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
type Reroll = Extract<RecognitionEvent, { type: 'factor-reroll' }>;

describe('재획득 인자선택 화면', () => {
  it('회차 화면 15장만 이 화면으로 판별하고, 확인 대화상자는 아니다', async () => {
    for (const name of [...Object.keys(truth.frames), 'fold_reroll_confirm']) {
      const info = await createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }).ingest(await load(name), { profiles, manualArea: null, areaCandidates });
      expect(info.kind, name).toBe(name in truth.frames ? 'factor-reroll' : 'other');
    }
  }, 60_000);

  it('[인자 목록] 단추가 없으면 같은 틀(초록 사선 띠와 아래 단추)이어도 이 화면이 아니다(D380)', async () => {
    const img = await load(Object.keys(truth.frames)[0]!);
    // 단추 자리(1080×2520에서 600~1040, 1710~1790)를 바탕색으로 지운다
    const k = 720 / 1080;
    for (let y = Math.round(1710 * k); y < Math.round(1792 * k); y++)
      for (let x = Math.round(600 * k); x < Math.round(1040 * k); x++)
        img.data.set([255, 255, 255, 255], (y * 720 + x) * 4);
    const info = await createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    }).ingest(img, { profiles, manualArea: null, areaCandidates });
    expect(info.kind).toBe('other');
  });

  it('단추 자리를 재지 않은 태블릿에서는 단추가 어긋나도 이 화면으로 받고, 맞았는지를 진단에 남긴다(D380)', async () => {
    const { image } = await reframe('fold/fold_reroll_r1_1.jpg', FOLD_REROLL, {
      aspect: 1904 / 3040,
    });
    const buttons = async (img: typeof image) => {
      const lines: string[] = [];
      const r = await runFrames([async () => img, async () => img], {
        profiles,
        sampler: { skipSimilar: false },
        debug: (l) => lines.push(l),
      });
      expect(new Set(r.kinds)).toEqual(new Set(['factor-reroll']));
      return lines.filter((l) => l.includes('reroll button='));
    };
    // 화면에 들어올 때 한 번만
    expect(await buttons(image)).toEqual([expect.stringContaining('button=1 dy=0.0000')]);
    const { width: W, height: H } = image;
    const blank = { ...image, data: new Uint8ClampedArray(image.data) };
    for (let y = Math.round(0.73 * H); y < Math.round(0.79 * H); y++)
      for (let x = Math.round(0.5 * W); x < Math.round(0.95 * W); x++)
        blank.data.set([255, 255, 255, 255], (y * W + x) * 4);
    expect(await buttons(blank)).toEqual([
      expect.stringMatching(/button=0 dy=n at=255,255,255\/0 hidden=0$/),
    ]);
  }, 60_000);
});

describe.skipIf(!hasKoreanFont)('재획득 인자선택 화면: 읽기', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  const run = async (names: (string | Awaited<ReturnType<typeof load>>)[], each: number) => {
    const imgs = await Promise.all(names.map((n) => (typeof n === 'string' ? load(n) : n)));
    const r = await runFrames(
      imgs.flatMap((img) => Array.from({ length: each }, () => async () => img)),
      { ocr, profiles, areaCandidates, factorNames, sampler: { skipSimilar: false } },
    );
    const last = new Map<string, Reroll>();
    for (const e of r.events) if (e.type === 'factor-reroll') last.set(e.key, e);
    return { ...r, pages: [...last.values()] };
  };

  it('넘기는 중인 화면과 확인 대화상자에서는 아무것도 내지 않는다', async () => {
    const r = await run(truth.none, 5);
    expect(r.pages).toEqual([]);
  }, 120_000);

  it('막대가 목록보다 한 줄 늦은 프레임이 끼어도 이름·별·줄 그림이 모두 제 줄의 것이다(D162)', async () => {
    const top = await load('fold_reroll_r3_1');
    const bottom = await load('fold_reroll_r3_3');
    // 빨리 내리는 중: 스크롤 막대(x 702~706)만 한 줄(29px)만큼 위에 있다
    const late = { ...bottom, data: new Uint8ClampedArray(bottom.data) };
    for (let y = 438; y < 1118; y++)
      for (let x = 702; x < 706; x++) {
        const thumb = y >= 861 - 29 && y < 1118 - 29;
        late.data.set(
          thumb ? [122, 119, 136, 255] : [208, 207, 212, 255],
          (y * late.width + x) * 4,
        );
      }
    const clean = (await run([top, top, top, bottom, bottom, bottom], 1)).pages[0]!;
    const mixed = (await run([top, top, top, late, bottom, bottom, bottom], 1)).pages[0]!;
    const want = truth.rounds['3']!;
    expect(mixed.rows.map((r) => r.index)).toEqual(clean.rows.map((r) => r.index));
    for (const [i, r] of mixed.rows.entries()) {
      const w = want[r.index]!;
      expect(normalizeFactorName(r.name ?? ''), w.name).toBe(normalizeFactorName(w.name));
      expect(r.stars, w.name).toBe(w.stars);
      expect(
        signatureMaxDiff(regionSignature(r.thumb!), regionSignature(clean.rows[i]!.thumb!)),
        w.name,
      ).toBeLessThanOrEqual(5);
    }
  }, 300_000);

  it('회차 화면을 차례로 넣으면(사이에 넘기는 장면) 다섯 회차가 섞이지 않고, 틀린 값을 확실한 값으로 내지 않는다', async () => {
    const names = Object.keys(truth.frames);
    names.splice(3, 0, 'fold_reroll_turning');
    const { pages } = await run([...names, 'fold_reroll_confirm'], 3);
    expect(pages.map((p) => [p.set, p.round, p.total])).toEqual(
      [4, 3, 2, 1, 0].map((round) => [1, round, truth.rounds[round]!.length]),
    );
    const count = { rows: 0, name: 0, stars: 0, sure: 0 };
    const wrong: string[] = [];
    for (const p of pages) {
      const want = truth.rounds[p.round!]!;
      expect(p.rows.map((r) => r.index)).toEqual(want.map((_, i) => i));
      for (const [i, w] of want.entries()) {
        const got = p.rows[i]!;
        const name = normalizeFactorName(got.name ?? '') === normalizeFactorName(w.name);
        count.rows++;
        if (name) count.name++;
        if (got.stars === w.stars) count.stars++;
        if (got.sure) count.sure++;
        expect(got.color, w.name).toBe(w.color ?? 'white');
        if ((got.sure && !name) || (got.stars !== null && got.stars !== w.stars))
          wrong.push(`${p.round}:${i} ${w.name} ${w.stars} → ${got.name} ${got.stars}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(count.rows).toBe(106);
    expect(count.name).toBe(106);
    expect(count.stars).toBe(106);
    // 장면마다 세 장뿐이라 두 번 같게 읽힐 틈이 없던 줄이 있다
    expect(count.sure).toBeGreaterThanOrEqual(85);
    expect(pages.every((p) => p.complete)).toBe(true);
  }, 400_000);
});
