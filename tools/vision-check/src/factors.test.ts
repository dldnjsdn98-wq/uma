/**
 * 인자 사진 인식 정확도(T12 완료 기준 2). 실제 게임 캡처가 없어 합성 화면(fixtures/factors/synth.mjs)을 쓴다.
 * - 카드 방식 12개체(2열, 청·적·녹·흰 카드) + 블록 방식 4개체(1열 목록)
 * - 인식 → 사전 이름 보정(suggestFactorName) 후 이름·별·카드 색을 정답과 비교
 * - `FACTORS_OCR_REPORT=1`이면 packages/features/factors/docs/ocr-accuracy.md에 표를 쓴다.
 * 한글 글꼴이 없는 환경에서는 건너뛴다.
 */
import { execSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { afterAll, describe, expect, it } from 'vitest';
import { createTesseractOcr, type RgbaImage, type TesseractCreateWorker } from '@uma/vision';
import {
  BLUE_FACTORS,
  RED_FACTORS,
  buildFactorCatalog,
  normalizeFactorName,
  suggestFactorName,
} from '@uma/domain/factors';
import { recognizeFactorImages, type RecognizedRow } from '@uma/feature-factors/recognize';
import type { FactorCatalogFile, FactorDetailsFile, SkillIndexFile } from '@uma/schema/data';
import {
  factorCardsSvg,
  factorListSvg,
  rng,
  sampleIndividual,
  type SynthEntry,
} from '../../../fixtures/factors/synth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(import.meta.url);
/** 앱처럼 두 언어를 한 폴더에서 읽게 모은다(패키지는 언어마다 따로다) */
const LANG = mkdtempSync(path.join(os.tmpdir(), 'uma-ocr-'));
for (const l of ['kor', 'eng'])
  copyFileSync(
    path.join(
      path.dirname(require.resolve(`@tesseract.js-data/${l}/package.json`)),
      `4.0.0_best_int/${l}.traineddata.gz`,
    ),
    path.join(LANG, `${l}.traineddata.gz`),
  );
const hasKoreanFont = (() => {
  try {
    return execSync('fc-list :lang=ko', { encoding: 'utf8' }).trim().length > 0;
  } catch {
    return false;
  }
})();

const json = <T>(rel: string): T => require(path.join(ROOT, rel)) as T;
const skills = json<SkillIndexFile>('packages/data/generated/skills/index.json').items;
const catalog = buildFactorCatalog({
  skills,
  details: json<FactorDetailsFile>('packages/data/generated/factor-details.json').items,
  catalog: json<FactorCatalogFile>('packages/data/generated/factor-catalog.json'),
});

// 이름 풀: 청·적 전부 + 한국어 고유 계승(녹) + 흰 스킬. 결정적으로 고른다
const r0 = rng(12);
const pick = <T>(xs: T[], n: number) => [...xs].sort(() => r0() - 0.5).slice(0, n);
const pool: Omit<SynthEntry, 'stars'>[] = [
  ...BLUE_FACTORS.map((name) => ({ name, tone: 'stat' as const })),
  ...RED_FACTORS.map((name) => ({ name, tone: 'aptitude' as const })),
  ...pick(
    skills.filter((s) => s.localized && s.inherited && s.name.length <= 14),
    40,
  ).map((s) => ({ name: s.name, tone: 'unique' as const })),
  ...pick(
    skills.filter((s) => s.localized && s.factorEligible && !s.inherited && !s.name.endsWith('×')),
    120,
  ).map((s) => ({ name: s.name, tone: 'skill' as const })),
];

/** 라틴 문자가 든 인자 이름(사전 전체에서). 분류에 맞는 카드 색으로 그린다 */
const latinPool: Omit<SynthEntry, 'stars'>[] = catalog
  .entries()
  .filter((e) => /[A-Za-z]/.test(e.name))
  .map((e) => ({ name: e.name, tone: e.category === 'unique' ? 'unique' : 'skill' }));

async function raster(svg: string): Promise<RgbaImage> {
  const { data, info } = await sharp(Buffer.from(svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

interface Tally {
  total: number;
  name: number;
  stars: number;
  color: number;
  colorTotal: number;
  found: number;
  calls: number;
}
const empty = (): Tally => ({
  total: 0,
  name: 0,
  stars: 0,
  color: 0,
  colorTotal: 0,
  found: 0,
  calls: 0,
});

function score(truth: SynthEntry[], rows: RecognizedRow[], t: Tally, cards: boolean) {
  t.total += truth.length;
  t.found += Math.min(rows.length, truth.length);
  const used = new Set<number>();
  for (const e of truth) {
    const k = rows.findIndex(
      (row, i) =>
        !used.has(i) &&
        normalizeFactorName(suggestFactorName(row, catalog).name) === normalizeFactorName(e.name),
    );
    if (k >= 0) {
      used.add(k);
      t.name++;
      if (rows[k]!.stars === e.stars) t.stars++;
      if (cards && e.tone !== 'skill') {
        t.colorTotal++;
        if (rows[k]!.colorCategory === e.tone) t.color++;
      }
    } else {
      misses.push(`${e.name} ← ${rows.map((r) => r.raw ?? r.name).join(' | ')}`.slice(0, 300));
    }
  }
}

const misses: string[] = [];
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '—');

describe.skipIf(!hasKoreanFont)('인자 사진 인식 정확도(합성 fixture)', () => {
  const ocr = createTesseractOcr({
    createWorker: createWorker as unknown as TesseractCreateWorker,
    workerOptions: { langPath: LANG, gzip: true, cachePath: os.tmpdir(), cacheMethod: 'none' },
  });
  let calls = 0;
  const counting = {
    recognize: (...a: Parameters<typeof ocr.recognize>) => {
      calls++;
      return ocr.recognize(...a);
    },
    dispose: () => ocr.dispose(),
  };
  afterAll(async () => {
    await ocr.dispose();
    rmSync(LANG, { recursive: true, force: true });
  });
  const cards = empty();
  const blocks = empty();
  const latin = empty();

  it('카드 방식(2열) 12개체', async () => {
    const r = rng(1);
    for (let i = 0; i < 12; i++) {
      const truth = sampleIndividual(r, pool, 8 + Math.floor(r() * 9));
      const img = await raster(factorCardsSvg(truth).svg);
      calls = 0;
      const res = await recognizeFactorImages([img], { columns: 2, ocr: counting });
      cards.calls += calls;
      score(truth, res.rows, cards, true);
    }
    expect(cards.stars / cards.name).toBeGreaterThanOrEqual(0.95);
    expect(cards.color / cards.colorTotal).toBeGreaterThanOrEqual(0.95);
    expect(cards.name / cards.total).toBeGreaterThanOrEqual(0.85);
  }, 600_000);

  it('카드 방식(2열), 라틴 문자 이름 8개체', async () => {
    const r = rng(3);
    for (let i = 0; i < 8; i++) {
      const truth = sampleIndividual(r, latinPool, 8 + Math.floor(r() * 9));
      const img = await raster(factorCardsSvg(truth).svg);
      calls = 0;
      const res = await recognizeFactorImages([img], { columns: 2, ocr: counting });
      latin.calls += calls;
      score(truth, res.rows, latin, true);
    }
    expect(latin.stars / latin.name).toBeGreaterThanOrEqual(0.95);
    expect(latin.name / latin.total).toBeGreaterThanOrEqual(0.55);
  }, 600_000);

  it('블록 방식(1열) 4개체', async () => {
    const r = rng(2);
    for (let i = 0; i < 4; i++) {
      const truth = sampleIndividual(r, pool, 6 + Math.floor(r() * 5));
      const img = await raster(factorListSvg(truth).svg);
      calls = 0;
      const res = await recognizeFactorImages([img], { columns: 1, ocr: counting });
      blocks.calls += calls;
      score(truth, res.rows, blocks, false);
    }
    expect(blocks.stars / blocks.name).toBeGreaterThanOrEqual(0.9);
    // 1열 목록은 보조 경로(실제 인자 화면은 2열 카드)라 낮은 기준으로 회귀만 막는다
    expect(blocks.name / blocks.total).toBeGreaterThanOrEqual(0.55);
  }, 600_000);

  afterAll(() => {
    const line = (label: string, t: Tally, n: number) =>
      `| ${label} | ${n} | ${t.total} | ${pct(t.found, t.total)} | ${pct(t.name, t.total)} | ${pct(t.stars, t.name)} | ${pct(t.color, t.colorTotal)} | ${(t.calls / n).toFixed(1)} |`;
    const table = [
      '| 방식 | 개체 | 인자 | 행 검출 | 이름(사전 보정 후) | 별 수(이름이 맞은 행 중) | 카드 색(청·적·녹, 이름이 맞은 행 중) | 개체당 OCR 호출 |',
      '|---|---:|---:|---:|---:|---:|---:|---:|',
      line('카드(2열)', cards, 12),
      line('카드(2열), 라틴 문자 이름', latin, 8),
      line('블록(1열)', blocks, 4),
    ].join('\n');
    console.warn(`\n${table}\n`);
    if (process.env.FACTORS_OCR_DEBUG)
      writeFileSync(process.env.FACTORS_OCR_DEBUG, misses.join('\n'));
    if (process.env.FACTORS_OCR_REPORT)
      writeFileSync(
        path.join(ROOT, 'packages/features/factors/docs/ocr-accuracy.md'),
        `# 인자 사진 인식 정확도표 (T12)\n\n` +
          `- 입력: **합성 fixture**(\`fixtures/factors/synth.mjs\`, 실제 게임 캡처 아님). 인자명은 현재 데이터(청·적 전부, 한국어 고유 계승 40종, 흰 스킬 120종)에서 고정 시드로 뽑았다. '라틴 문자 이름'은 사전에서 라틴 문자가 든 이름만 뽑은 것이다.\n` +
          `- 엔진: tesseract.js + 동봉 kor·eng(4.0.0_best_int), 글꼴 WenQuanYi Zen Hei. 측정: \`FACTORS_OCR_REPORT=1 pnpm vitest run tools/vision-check/src/factors.test.ts\`\n` +
          `- 이름은 인식 결과를 사전 정식명 후보로 보정한 뒤 정답과 같은지 본다(화면에서는 후보로만 제시, 확인 전).\n\n${table}\n\n` +
          `- 카드 방식은 이름 칸을 쌓아 한국어로 한 번에 읽고(PSM 6), 비었거나 신뢰도 75 미만인 칸만 한국어·영어로 다시 읽어(PSM 7) 나은 쪽을 쓴다. 현행은 인자마다 OCR을 따로 불렀다(개체당 인자 수만큼).\n` +
          `- 실제 캡처를 받으면 같은 표를 다시 만든다(글꼴·압축·배경 무늬가 달라 수치가 바뀔 수 있다).\n`,
      );
  });
});
