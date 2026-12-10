import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- JS 스크립트(타입 없음)
import { createZip } from '../scripts/zip.mjs';

const root = resolve(import.meta.dirname, '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'public/manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

describe('manifest (최소 권한)', () => {
  it('MV3, storage 권한만, 인벤 친구 페이지에서만 실행', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['storage']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts).toEqual([
      expect.objectContaining({
        matches: ['https://uma.inven.co.kr/dataninfo/friends/*'],
        js: ['content.js'],
      }),
    ]);
    expect(manifest.background).toBeUndefined();
    expect(manifest.web_accessible_resources).toBeUndefined();
  });
  it('버전은 package.json과 같다', () => {
    expect(manifest.version).toBe(pkg.version);
  });
});

describe('createZip', () => {
  it('로컬 헤더·중앙 디렉터리·끝 레코드를 쓰고 내용을 되살릴 수 있다', () => {
    const data = new TextEncoder().encode('인자 공방 '.repeat(50));
    const zip: Buffer = createZip([{ name: 'a/b.txt', data }]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    const nameLen = zip.readUInt16LE(26);
    const size = zip.readUInt32LE(18);
    expect(zip.subarray(30, 30 + nameLen).toString()).toBe('a/b.txt');
    expect(zip.readUInt16LE(8)).toBe(8);
    const body = zip.subarray(30 + nameLen, 30 + nameLen + size);
    expect(new Uint8Array(inflateRawSync(body))).toEqual(data);
  });
});
