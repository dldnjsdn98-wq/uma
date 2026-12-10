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
  thumbWidth: { cards: 160, supports: 160 },
};

type Kind = 'cards' | 'supports';

export async function buildAssets(srcDir: string): Promise<AssetsManifest> {
  const sharp = (await import('sharp')).default;
  sharp.concurrency(1); // 결정적 출력
  const encoder = `sharp ${sharp.versions.sharp} / libvips ${sharp.versions.vips} / libwebp ${sharp.versions.webp ?? '?'}`;
  const items: AssetsManifest['items'] = [];
  const missing: string[] = [];
  for (const kind of ['cards', 'supports'] as Kind[]) {
    const ids: string[] = readJson(path.join(GENERATED, `${kind}.json`)).items.map((x: { id: string }) => x.id);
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
      const full = await sharp(input)
        .webp({ quality: ASSET_SETTINGS.quality, alphaQuality: 90, effort: 6, smartSubsample: true })
        .toBuffer();
      const thumb = await sharp(input)
        .resize({ width: ASSET_SETTINGS.thumbWidth[kind], kernel: 'lanczos3' })
        .webp({ quality: ASSET_SETTINGS.thumbQuality, alphaQuality: 90, effort: 6, smartSubsample: true })
        .toBuffer();
      writeFile(path.join(outDir, `${id}.webp`), full);
      writeFile(path.join(outDir, 'thumb', `${id}.webp`), thumb);
      items.push({ kind, id, w: meta.width ?? 0, h: meta.height ?? 0, srcBytes: input.length, bytes: full.length, thumbBytes: thumb.length });
    }
  }
  const manifest: AssetsManifest = {
    schemaVersion: 1,
    settings: { ...ASSET_SETTINGS, encoder },
    items,
  };
  AssetsManifestSchema.parse(manifest);
  writeFile(path.join(ASSETS_ROOT, 'manifest.json'), stringify(manifest, true));
  const sum = (k: Kind, f: 'srcBytes' | 'bytes' | 'thumbBytes') => items.filter((i) => i.kind === k).reduce((s, i) => s + i[f], 0);
  for (const k of ['cards', 'supports'] as Kind[]) {
    console.log(
      `${k}: ${items.filter((i) => i.kind === k).length}장 PNG ${(sum(k, 'srcBytes') / 1e6).toFixed(1)}MB → WebP ${(sum(k, 'bytes') / 1e6).toFixed(1)}MB + 썸네일 ${(sum(k, 'thumbBytes') / 1e6).toFixed(2)}MB`,
    );
  }
  if (missing.length) console.warn(`원본 이미지 없음 ${missing.length}건: ${missing.join(', ')}`);
  return manifest;
}
