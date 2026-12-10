/**
 * Node 전용(테스트·도구·Electron main): 폴더에서 생성 JSON을 읽는 fetcher.
 * 브라우저 번들에 fs가 섞이지 않도록 별도 진입점(@uma/data/node)으로 둔다.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JsonFetcher } from './client';

/** 이 패키지의 generated 폴더 */
export const GENERATED_DIR = fileURLToPath(new URL('../generated/', import.meta.url));

export function readFromDirectory(dir: string = GENERATED_DIR): JsonFetcher {
  return async (rel) => {
    try {
      return JSON.parse(await readFile(path.join(dir, rel), 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  };
}
