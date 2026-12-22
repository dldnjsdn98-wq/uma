/** legacy 엔진·데이터 읽기. 저장소에서 legacy/를 실행하는 곳은 tools/golden뿐이다(기준값 생성 전용 예외). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const LEGACY = path.join(REPO, 'legacy/dist');

/** legacy 모듈(legacy/dist/*.js) */
export const legacy = (m) => import(pathToFileURL(path.join(LEGACY, m)).href);

const cache = new Map();
/** legacy 데이터(legacy/dist/data/*.json). 같은 파일은 한 번만 읽는다 */
export function data(f) {
  if (!cache.has(f))
    cache.set(f, JSON.parse(fs.readFileSync(path.join(LEGACY, 'data', f), 'utf8')));
  return cache.get(f);
}
