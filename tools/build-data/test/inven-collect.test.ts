/**
 * 완료 기준 5: 캐시가 있으면 네트워크 없이 같은 sources를 다시 만든다(결정적).
 * 캐시(tools/build-data/cache/inven)는 커밋하지 않으므로, 없는 환경(CI)에서는 건너뛴다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CACHE } from '../src/collect/inven/client';
import { collectInvenEvents, KR_EVENTS_DIR } from '../src/collect/inven/index';

const hasCache = fs.existsSync(path.join(DEFAULT_CACHE, 'list.json'));

describe.skipIf(!hasCache)('인벤 수집 재현(캐시 있을 때만)', () => {
  it('--offline 재생성 결과가 커밋된 sources/training-events-kr와 바이트 단위로 같다', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'inven-'));
    const log = console.log;
    console.log = () => {};
    try {
      await collectInvenEvents({ offline: true, outDir: out });
    } finally {
      console.log = log;
    }
    // REPORT.md는 generated 카탈로그(이름 대조)에도 의존해 비교하지 않는다
    for (const f of ['chara.json', 'support.json', 'common.json']) {
      expect(fs.readFileSync(path.join(out, f), 'utf8'), f).toBe(
        fs.readFileSync(path.join(KR_EVENTS_DIR, f), 'utf8'),
      );
    }
    fs.rmSync(out, { recursive: true });
  }, 120_000);
});
