/** 저장소의 공개 데이터(도감 이미지·생성 데이터) 위치와 읽기 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ASSETS = path.join(ROOT, 'packages/assets/images');
export const DATA = path.join(ROOT, 'packages/data/generated');

export const readJson = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));
