/**
 * OcrEngine(tesseract.js 어댑터) 실제 인식 확인: 동봉하는 kor 학습 데이터(4.0.0_best_int)로
 * 한국어 줄을 읽는다. 한글 글꼴이 없는 환경(일부 CI)에서는 그림을 만들 수 없어 건너뛴다.
 */
import { execSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { afterAll, describe, expect, it } from 'vitest';
import { createTesseractOcr, type TesseractCreateWorker } from '@uma/vision';

const require = createRequire(import.meta.url);
const LANG = path.join(
  path.dirname(require.resolve('@tesseract.js-data/kor/package.json')),
  '4.0.0_best_int',
);
const hasKoreanFont = (() => {
  try {
    return execSync('fc-list :lang=ko', { encoding: 'utf8' }).trim().length > 0;
  } catch {
    return false;
  }
})();

async function textImage(lines: string[]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${lines.length * 70 + 40}">
    <rect width="100%" height="100%" fill="white"/>
    ${lines.map((l, i) => `<text x="30" y="${70 + i * 70}" font-size="44" font-family="sans-serif">${l}</text>`).join('')}
  </svg>`;
  const { data, info } = await sharp(Buffer.from(svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

describe.skipIf(!hasKoreanFont)('OcrEngine + tesseract.js(kor)', () => {
  const ocr = createTesseractOcr({
    createWorker: createWorker as unknown as TesseractCreateWorker,
    workerOptions: { langPath: LANG, gzip: true, cachePath: os.tmpdir(), cacheMethod: 'none' },
  });
  afterAll(() => ocr.dispose());

  it('한국어 줄을 위→아래로 읽고, 영역(rect)만 읽을 수 있다', async () => {
    const img = await textImage(['스피드 3', '근성 2']);
    const r = await ocr.recognize(img, { psm: 6 });
    const text = r.lines.map((l) => l.text.replace(/\s/g, '')).join('|');
    expect(text).toContain('스피드3');
    expect(text).toContain('근성2');
    const only = await ocr.recognize(img, {
      psm: 7,
      rect: { x: 0, y: 84, width: 900, height: 96 },
    });
    expect(only.text.replace(/\s/g, '')).toContain('근성2');
  }, 120_000);
});
