import { createReadStream, existsSync, statSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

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

const TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.bin': 'application/octet-stream',
};

/** 요청 경로 → 실제 파일(마운트 밖으로 나가는 경로는 거부) */
export function resolveStatic(urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split('?')[0]!).replace(/^\/+/, '');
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
    name: 'uma-static',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const base = server.config.base.replace(/^\.?\//, '');
        const path = (req.url ?? '').replace(/^\/+/, '').replace(base, '');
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
    },
  };
}
