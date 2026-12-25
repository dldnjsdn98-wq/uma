/**
 * 카드·서포트의 일본·한국 출시일 스냅숏(sources/releases.json). GameTora 공개 데이터의 release·release_ko만 쓴다.
 * GameTora는 한국 날짜를 출시된 뒤에 채운다(예정일은 비워 둔다). 한·일 격차 모델의 근거이기도 하다.
 *
 *   pnpm --filter @uma/build-data collect releases
 */
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from '../paths';
import { numericSort, sid, stringify, writeFile } from '../util';
import { gametoraDataUrl, politeJson } from './http';

interface Release {
  id: string;
  jp: string | null;
  kr: string | null;
}

/** GameTora 카드·서포트 목록 → 출시일(id순) */
export const toReleases = (items: readonly any[], idKey: 'card_id' | 'support_id'): Release[] =>
  items
    .map((x) => ({ id: sid(x[idKey]), jp: x.release ?? null, kr: x.release_ko ?? null }))
    .sort((a, b) => numericSort(a.id, b.id));

export async function collectReleases(): Promise<void> {
  const list = async (name: string) =>
    (await politeJson(await gametoraDataUrl(name), 1500)) as any[];
  const cards = toReleases(await list('character-cards'), 'card_id');
  const supports = toReleases(await list('support-cards'), 'support_id');
  const file = path.join(SOURCES, 'releases.json');
  writeFile(
    file,
    stringify(
      {
        source: 'https://gametora.com/ko/umamusume (character-cards, support-cards)',
        collectedAt: todayKst(),
        cards,
        supports,
      },
      true,
    ),
  );
  console.log(`releases: 카드 ${cards.length}, 서포트 ${supports.length} → ${file}`);
}
