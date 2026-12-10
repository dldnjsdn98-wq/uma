#!/usr/bin/env node
/**
 * dist/ → release/uma-inven-friend-filter-<버전>.zip
 * 크롬 "압축해제된 확장 프로그램 로드"는 이 ZIP을 푼 폴더를 고른다.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createZip } from './zip.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'release');

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8'));
if (manifest.version !== pkg.version) {
  throw new Error(
    `manifest 버전(${manifest.version})과 package.json 버전(${pkg.version})이 다릅니다`,
  );
}

function* walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

const files = [...walk(DIST)].map((p) => ({
  name: relative(DIST, p).split(sep).join('/'),
  data: readFileSync(p),
}));
mkdirSync(OUT, { recursive: true });
const file = join(OUT, `uma-inven-friend-filter-${pkg.version}.zip`);
writeFileSync(file, createZip(files));
process.stdout.write(`${relative(process.cwd(), file)} (${files.length}개 파일)\n`);
