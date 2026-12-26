import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveStatic, STATIC_FILES, STATIC_MOUNTS } from './index.ts';
import { APK_ONLY_LICENSES, LICENSE_COLLECTIONS } from './licenses.ts';

describe('정적 자산 서빙(T01 산출물)', () => {
  it('data/·assets/ 경로를 실제 파일로 바꾼다', () => {
    expect(resolveStatic('data/cards.json')).toMatch(/packages\/data\/generated\/cards\.json$/);
    expect(resolveStatic('/assets/images/supports/md/30001.webp?v=1')).toMatch(
      /packages\/assets\/images\/supports\/md\/30001\.webp$/,
    );
  });
  it('마운트 밖·없는 파일은 거부', () => {
    expect(resolveStatic('data/../../package.json')).toBeNull();
    expect(resolveStatic('data/%2e%2e/%2e%2e/package.json')).toBeNull();
    expect(resolveStatic('data/없는파일.json')).toBeNull();
    expect(resolveStatic('src/main.ts')).toBeNull();
  });
  it('OCR 런타임·학습 데이터·라이선스를 로컬 파일로 내보낸다', () => {
    expect(resolveStatic('assets/ocr/worker.min.js')).toMatch(
      /tesseract\.js\/dist\/worker\.min\.js$/,
    );
    expect(resolveStatic('assets/ocr/kor.traineddata.gz')).toMatch(/kor\.traineddata\.gz$/);
    expect(resolveStatic('assets/ocr/eng.traineddata.gz')).toMatch(/eng\.traineddata\.gz$/);
    expect(resolveStatic('assets/ocr/tesseract-core-simd-lstm.wasm.js')).not.toBeNull();
    expect(resolveStatic('assets/licenses/opencv-js.txt')).not.toBeNull();
    expect(resolveStatic('assets/ocr/../vision/orb-cards.json')).toBeNull();
  });
  it('라이선스 전문은 모두 실제 파일이 있다(설정 > 정보 링크)', () => {
    const licenses = STATIC_FILES.filter((f) => f.url.startsWith('assets/licenses/'));
    expect(licenses.length).toBeGreaterThanOrEqual(12);
    for (const f of licenses) expect(resolveStatic(f.url), f.url).not.toBeNull();
  });
  it('설정 화면이 여는 라이선스 경로와 내보내는 파일이 서로 같다(shell·workers 목록 대조)', () => {
    const linked = ['packages/features/shell/src/about.ts', 'packages/workers/src/index.ts']
      .flatMap((f) => [
        ...readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').matchAll(
          /'(licenses\/[\w.-]+\.txt)'/g,
        ),
      ])
      .map((m) => `assets/${m[1]}`)
      .sort();
    const shipped = [...STATIC_FILES.map((f) => f.url), ...LICENSE_COLLECTIONS.map((f) => f.url)]
      .concat(APK_ONLY_LICENSES)
      .filter((u) => u.startsWith('assets/licenses/'))
      .sort();
    expect(shipped).toEqual(linked);
  });
  it('경로 이름은 runtime의 DATA_BASE·ASSET_BASE와 같다', async () => {
    const { ASSET_BASE, DATA_BASE } = await import('@uma/runtime');
    expect(STATIC_MOUNTS.map((m) => m.url)).toEqual([
      DATA_BASE,
      `${ASSET_BASE}/images`,
      `${ASSET_BASE}/vision`,
    ]);
  });
});
