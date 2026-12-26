import { createReadStream, existsSync, statSync } from 'node:fs';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { LICENSE_COLLECTIONS, LICENSE_FILES, licenseGuard } from './licenses.ts';

export { resolveAppVersion } from './app-version.ts';
export { licenseGuard } from './licenses.ts';

/**
 * T01 산출물(데이터 JSON·이미지·ORB 템플릿)을 앱이 정적 파일로 내보내는 Vite 플러그인.
 *  - 개발 서버: 아래 경로를 그대로 서빙
 *  - 빌드: 출력 폴더로 복사
 * 경로 이름은 `@uma/runtime`의 DATA_BASE·ASSET_BASE와 같다(앱 기준 상대 경로).
 */
const ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));

export const STATIC_MOUNTS = [
  { url: 'data', dir: join(ROOT, 'packages/data/generated') },
  { url: 'assets/images', dir: join(ROOT, 'packages/assets/images') },
  { url: 'assets/vision', dir: join(ROOT, 'packages/assets/vision') },
] as const;

/**
 * 개별 파일(T03): OCR 런타임·한국어 학습 데이터와 엔진 라이선스. 실행 중 외부 CDN에 접속하지 않도록 앱이 함께 내보낸다.
 * 원본은 @uma/workers의 의존성(pnpm 링크) 안에 있다. `@uma/workers/ocr`가 `assets/ocr/`를 쓴다.
 */
const WORKERS_NM = join(ROOT, 'packages/workers/node_modules');
const TESS_CORE = join(WORKERS_NM, 'tesseract.js-core');
export const STATIC_FILES: readonly { url: string; file: string }[] = [
  { url: 'assets/ocr/worker.min.js', file: join(WORKERS_NM, 'tesseract.js/dist/worker.min.js') },
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].map(
    (n) => ({ url: `assets/ocr/${n}.wasm.js`, file: join(TESS_CORE, `${n}.wasm.js`) }),
  ),
  // 학습 데이터: 한국어 + 영어(라틴 문자 인자명용, T12. 'kor+eng'로 불러올 때만 내려받는다)
  ...['kor', 'eng'].map((l) => ({
    url: `assets/ocr/${l}.traineddata.gz`,
    file: join(WORKERS_NM, `@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`),
  })),
  { url: 'assets/licenses/opencv-js.txt', file: join(WORKERS_NM, '@techstark/opencv-js/LICENSE') },
  { url: 'assets/licenses/tesseract-js.txt', file: join(WORKERS_NM, 'tesseract.js/LICENSE.md') },
  { url: 'assets/licenses/tesseract-core.txt', file: join(TESS_CORE, 'LICENSE') },
  // 앱 라이브러리 라이선스 전문(설정 > 정보, shell의 LIBRARY_LICENSES와 같은 경로 — index.test.ts가 대조)
  ...LICENSE_FILES,
];

const TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.bin': 'application/octet-stream',
  '.js': 'text/javascript; charset=utf-8',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
};

/** 요청 경로 → 실제 파일(마운트 밖으로 나가는 경로는 거부) */
export function resolveStatic(urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split('?')[0]!).replace(/^\/+/, '');
  const single = STATIC_FILES.find((f) => f.url === clean);
  if (single) return existsSync(single.file) ? single.file : null;
  for (const m of STATIC_MOUNTS) {
    if (clean !== m.url && !clean.startsWith(`${m.url}/`)) continue;
    const rel = clean.slice(m.url.length + 1);
    const file = normalize(join(m.dir, rel));
    if (!file.startsWith(m.dir + sep)) return null;
    return existsSync(file) && statSync(file).isFile() ? file : null;
  }
  return null;
}

export function umaStatic(): Plugin {
  let outDir = '';
  return {
    ...licenseGuard(),
    name: 'uma-static',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const base = server.config.base.replace(/^\.?\//, '');
        const path = (req.url ?? '').replace(/^\/+/, '').replace(base, '');
        const collection = LICENSE_COLLECTIONS.find((c) => c.url === path);
        if (collection) {
          res.setHeader('Content-Type', TYPES['.txt']!);
          res.end(collection.text());
          return;
        }
        const file = resolveStatic(path);
        if (!file) return next();
        res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    async closeBundle() {
      if (!outDir) return;
      for (const m of STATIC_MOUNTS) {
        if (existsSync(m.dir)) await cp(m.dir, join(outDir, m.url), { recursive: true });
      }
      for (const f of STATIC_FILES) {
        if (existsSync(f.file)) await cp(f.file, join(outDir, f.url));
      }
      for (const c of LICENSE_COLLECTIONS) {
        const to = join(outDir, c.url);
        await mkdir(dirname(to), { recursive: true });
        await writeFile(to, c.text());
      }
    },
  };
}
