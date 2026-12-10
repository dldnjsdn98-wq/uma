import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TOOL_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(TOOL_ROOT, '../..');
/** 런타임 데이터 원본(저장소에 포함된 legacy 산출물, 읽기 전용) */
export const LEGACY_DATA = path.join(REPO_ROOT, 'legacy/dist/data');
/** data/raw에서 뽑아 커밋한 작은 원본 스냅숏 */
export const SOURCES = path.join(TOOL_ROOT, 'sources');
export const OVERRIDES = path.join(TOOL_ROOT, 'overrides');
export const GENERATED = path.join(REPO_ROOT, 'packages/data/generated');
export const ASSETS_ROOT = path.join(REPO_ROOT, 'packages/assets');
