import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AssetsManifest, OrbTemplateIndex } from '@uma/schema/data';
import {
  assetUrl,
  cardImage,
  joinUrl,
  orbTemplatePaths,
  parseOrbTemplates,
  supportImage,
  THUMB_SIZES,
} from '../src/index';

const root = fileURLToPath(new URL('..', import.meta.url));
const json = (rel: string) => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));

describe('경로 헬퍼', () => {
  it('카드·서포트·썸네일 경로', () => {
    expect(cardImage('100101')).toBe('images/cards/100101.webp');
    expect(supportImage(30321, 32)).toBe('images/supports/sm/30321.webp');
    expect(supportImage(30321, 48)).toBe('images/supports/sm/30321.webp');
    expect(supportImage(30321, 72)).toBe('images/supports/md/30321.webp');
    expect(assetUrl('cards', 100101, 112, '/assets')).toBe('/assets/images/cards/md/100101.webp');
    expect(assetUrl('cards', 100101)).toBe('images/cards/100101.webp');
    expect(joinUrl('/a/', 'b')).toBe('/a/b');
    expect(() => cardImage('../x')).toThrow();
  });
});

describe('이미지 산출물', () => {
  const manifest = AssetsManifest.parse(json('manifest.json'));
  it('매니페스트의 모든 이미지·썸네일이 있고 크기가 맞다', () => {
    expect(Object.keys(manifest.settings.thumbs).sort()).toEqual(['md', 'sm']);
    for (const it of manifest.items) {
      expect(statSync(path.join(root, assetUrl(it.kind, it.id))).size).toBe(it.bytes);
      for (const size of THUMB_SIZES) {
        const tier = size <= 48 ? 'sm' : 'md';
        expect(statSync(path.join(root, assetUrl(it.kind, it.id, size))).size).toBe(
          it.thumbs[tier],
        );
      }
    }
  });
  it('데이터의 모든 카드·서포트에 이미지가 있다', () => {
    const data = (f: string) =>
      JSON.parse(readFileSync(path.join(root, '../data/generated', f), 'utf8')).items as {
        id: string;
      }[];
    for (const c of data('cards.json'))
      expect(existsSync(path.join(root, cardImage(c.id))), c.id).toBe(true);
    for (const s of data('supports.json'))
      expect(existsSync(path.join(root, supportImage(s.id))), s.id).toBe(true);
  });
});

describe('ORB 템플릿', () => {
  it.each(['cards', 'supports', 'low-supports'] as const)('%s: 메타 검증·파싱', (kind) => {
    const p = orbTemplatePaths(kind);
    const meta = OrbTemplateIndex.parse(json(p.meta));
    const buf = readFileSync(path.join(root, p.bin));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const list = parseOrbTemplates(meta, ab);
    expect(list.length).toBe(meta.items.length);
    expect(list.length).toBeGreaterThan(200);
    const t = list[0]!;
    expect(t.points.length).toBe(t.count * 2);
    expect(t.descriptors.length).toBe(t.count * 32);
    for (let i = 0; i < t.count; i++) {
      expect(t.points[i * 2]).toBeGreaterThanOrEqual(0);
      expect(t.points[i * 2]).toBeLessThanOrEqual(t.w);
    }
    expect(() => parseOrbTemplates(meta, ab.slice(0, 10))).toThrow();
  });
});
