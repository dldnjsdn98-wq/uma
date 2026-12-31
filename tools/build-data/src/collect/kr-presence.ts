/**
 * 한국 서버 출시 여부 스냅숏(sources/kr-presence.json).
 * 인벤 "이벤트 선택지 검색기" 목록(한국 서버 기준)에 실린 육성마·서포트 code(= 게임 id)를 모은다.
 * 목록에 있으면 한국에 출시된 것으로 본다. 인벤은 출시일을 주지 않으므로 날짜는 build가 정한다(catalog.ts).
 *
 *   pnpm --filter @uma/build-data collect -- kr-presence [--offline]
 */
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { numericSort, stringify, writeFile } from '../util';
import { INVEN_PAGE, InvenCache } from './inven/client';
import { parseInvenList } from './inven/list';
import type { CollectOptions } from './types';

export interface KrPresence {
  source: string;
  /** 목록을 받은 날(KST) */
  checkedAt: string;
  cards: string[];
  supports: string[];
}

export async function collectKrPresence(opts: CollectOptions = {}): Promise<KrPresence> {
  // 목록은 항상 새로 받는다(출시 반영이 목적). --offline이면 캐시 사용
  const cache = new InvenCache({ online: !opts.offline, refreshAll: !opts.offline });
  const entry = await cache.listPage();
  const list = parseInvenList(entry.response);
  const presence: KrPresence = {
    source: INVEN_PAGE,
    checkedAt: todayKst(Date.parse(entry.fetchedAt)),
    cards: list.umamusume.map((x) => x.code).sort(numericSort),
    supports: list.supportCard.map((x) => x.code).sort(numericSort),
  };
  writeFile(path.join(SOURCES, 'kr-presence.json'), stringify(presence, true));
  console.log(
    `kr-presence: 육성마 ${presence.cards.length}, 서포트 ${presence.supports.length} (${presence.checkedAt}) → sources/kr-presence.json`,
  );
  return presence;
}
