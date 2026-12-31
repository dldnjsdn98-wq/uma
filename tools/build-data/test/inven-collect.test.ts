/**
 * 완료 기준 5: 캐시가 있으면 네트워크 없이 같은 이벤트를 다시 만든다(결정적).
 * 캐시(tools/build-data/cache/inven)는 커밋하지 않으므로, 없는 환경(CI)에서는 건너뛴다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CACHE } from '../src/collect/inven/client';
import { collectInvenEvents, KR_EVENTS_DIR } from '../src/collect/inven/index';

/** 새 주인만 받은 환경에는 일부 캐시만 있다. 저장소의 주인이 모두 있어야 다시 만들 수 있다 */
const itemsOf = (dir: string, kind: string): { ownerId: string }[] =>
  JSON.parse(fs.readFileSync(path.join(dir, `${kind}.json`), 'utf8')).items;
const cached = (kind: string, type: string) =>
  itemsOf(KR_EVENTS_DIR, kind).every((o) =>
    fs.existsSync(path.join(DEFAULT_CACHE, 'detail', type, `${o.ownerId}.json`)),
  );
const hasCache =
  fs.existsSync(path.join(DEFAULT_CACHE, 'list.json')) &&
  cached('chara', 'umamusume') &&
  cached('support', 'supportCard');
/** 새 주인은 뒤에 더해지고 확인일은 받은 날이라, 주인별 내용만 견준다 */
const byOwner = (dir: string, kind: string) =>
  Object.fromEntries(itemsOf(dir, kind).map((o) => [o.ownerId, o]));

describe.skipIf(!hasCache)('인벤 수집 재현(캐시 있을 때만)', () => {
  it('--offline 재생성 결과가 커밋된 sources/training-events-kr와 같다', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'inven-'));
    const log = console.log;
    console.log = () => {};
    try {
      await collectInvenEvents({ offline: true, outDir: out });
    } finally {
      console.log = log;
    }
    // REPORT.md는 generated 카탈로그(이름 대조)에도 의존해 비교하지 않는다
    for (const kind of ['chara', 'support', 'common'])
      // 캐시가 저장소보다 앞서면(새 주인을 받아만 둔 때) 저장소의 주인만 견준다
      expect(byOwner(out, kind), kind).toMatchObject(byOwner(KR_EVENTS_DIR, kind));
    fs.rmSync(out, { recursive: true });
  }, 120_000);
});
