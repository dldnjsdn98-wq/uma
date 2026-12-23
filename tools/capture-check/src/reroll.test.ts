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
import { createFrameAnalyzer } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT, runFrames } from './harness.ts';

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
});

describe.skipIf(!hasKoreanFont)('재획득 인자선택 화면: 읽기', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  const run = async (names: string[], each: number) => {
    const imgs = await Promise.all(names.map(load));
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
    expect(count.name).toBeGreaterThanOrEqual(104);
    expect(count.stars).toBeGreaterThanOrEqual(104);
    // 장면마다 세 장뿐이라 두 번 같게 읽힐 틈이 없던 줄이 있다
    expect(count.sure).toBeGreaterThanOrEqual(85);
    // 재획득 3은 두 줄의 별이 터치 자국에 가린 장면뿐이라 덜 읽음으로 남는다
    expect(pages.filter((p) => p.complete).map((p) => p.round)).toEqual([4, 2, 1, 0]);
    expect(pages[1]!.rows.filter((r) => r.stars === null).map((r) => r.index)).toEqual([11, 13]);
  }, 400_000);
});
