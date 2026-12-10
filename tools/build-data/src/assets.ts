/**
 * 카드·서포트 PNG → WebP(+썸네일). 결과는 packages/assets/images 에 커밋한다.
 *
 *   pnpm --filter @uma/build-data assets -- --src <압축본>/dist/assets
 *
 * 같은 sharp(libvips) 버전이면 같은 바이트가 나온다. 버전은 manifest.settings.encoder에 남긴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { AssetsManifest } from '@uma/schema/data';
import { AssetsManifest as AssetsManifestSchema } from '@uma/schema/data';
import { ASSETS_ROOT, GENERATED } from './paths';
import { readJson, stringify, writeFile } from './util';

export const ASSET_SETTINGS = {
  format: 'webp' as const,
  quality: 82,
  thumbQuality: 78,
  /**
   * 화면 썸네일 크기 단계 32/48/72/112(05 문서 5.3)를 2배 해상도로 덮는 두 벌.
   * sm(96px) → 32·48, md(224px) → 72·112. 비율은 원본 고정.
   */
  thumbs: { sm: 96, md: 224 } as Record<string, number>,
};

type Kind = 'cards' | 'supports';
/** 원본·썸네일 공통 WebP 옵션(quality만 다르다) */
const webp = (quality: number) => ({ quality, alphaQuality: 90, effort: 6, smartSubsample: true });

export async function buildAssets(srcDir: string): Promise<AssetsManifest> {
  const sharp = (await import('sharp')).default;
  sharp.concurrency(1); // 결정적 출력
  const encoder = `sharp ${sharp.versions.sharp} / libvips ${sharp.versions.vips} / libwebp ${sharp.versions.webp ?? '?'}`;
  const items: AssetsManifest['items'] = [];
  const missing: string[] = [];
  for (const kind of ['cards', 'supports'] as Kind[]) {
    const ids: string[] = readJson(path.join(GENERATED, `${kind}.json`)).items.map(
      (x: { id: string }) => x.id,
    );
    const outDir = path.join(ASSETS_ROOT, 'images', kind);
    fs.rmSync(outDir, { recursive: true, force: true });
    for (const id of ids) {
      const src = path.join(srcDir, kind, `${id}.png`);
      if (!fs.existsSync(src)) {
        missing.push(`${kind}/${id}`);
        continue;
      }
      const input = fs.readFileSync(src);
      const meta = await sharp(input).metadata();
      const full = await sharp(input).webp(webp(ASSET_SETTINGS.quality)).toBuffer();
      writeFile(path.join(outDir, `${id}.webp`), full);
      const thumbs: Record<string, number> = {};
      for (const [tier, width] of Object.entries(ASSET_SETTINGS.thumbs)) {
        const thumb = await sharp(input)
          .resize({ width, kernel: 'lanczos3' })
          .webp(webp(ASSET_SETTINGS.thumbQuality))
          .toBuffer();
        writeFile(path.join(outDir, tier, `${id}.webp`), thumb);
        thumbs[tier] = thumb.length;
      }
      items.push({
        kind,
        id,
        w: meta.width ?? 0,
        h: meta.height ?? 0,
        srcBytes: input.length,
        bytes: full.length,
        thumbs,
      });
    }
  }
  const manifest: AssetsManifest = {
    schemaVersion: 1,
    settings: { ...ASSET_SETTINGS, encoder },
    items,
  };
  AssetsManifestSchema.parse(manifest);
  writeFile(path.join(ASSETS_ROOT, 'manifest.json'), stringify(manifest, true));
  const mb = (n: number) => (n / 1e6).toFixed(2);
  for (const k of ['cards', 'supports'] as Kind[]) {
    const list = items.filter((i) => i.kind === k);
    const sum = (f: (i: (typeof items)[number]) => number) => list.reduce((s, i) => s + f(i), 0);
    const tiers = Object.keys(ASSET_SETTINGS.thumbs).map(
      (t) => `${t} ${mb(sum((i) => i.thumbs[t] ?? 0))}MB`,
    );
    console.log(
      `${k}: ${list.length}장 PNG ${mb(sum((i) => i.srcBytes))}MB → WebP ${mb(sum((i) => i.bytes))}MB, 썸네일 ${tiers.join(', ')}`,
    );
  }
  if (missing.length) console.warn(`원본 이미지 없음 ${missing.length}건: ${missing.join(', ')}`);
  return manifest;
}
