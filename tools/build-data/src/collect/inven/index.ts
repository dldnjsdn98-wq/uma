/**
 * collect training-events --source inven
 *
 *   pnpm --filter @uma/build-data collect -- training-events --source inven [--refresh | --refresh-all | --offline]
 *
 * 1) 원본 수집(캐시 우선) → 2) 정규화·일본어 연결 → 3) sources/training-events-kr/*.json + REPORT.md
 * 캐시가 있으면 `--offline`으로 네트워크 없이 같은 결과를 다시 만든다(결정적).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TrainingEvent } from '@uma/schema/data';
import { isoToKstDate } from '@uma/data/server-date';
import { GENERATED, LEGACY_DATA, SOURCES } from '../../paths';
import { readJson, writeFile } from '../../util';
import { InvenCache, INVEN_PAGE } from './client';
import { fetchInven, type InvenRaw } from './fetch';
import { eventKey, legacyEventSummaries, linkJpRefs, normalizeEvents, splitCommon } from './normalize';
import { buildReport } from './report';

export const KR_EVENTS_DIR = path.join(SOURCES, 'training-events-kr');
export const ATTRIBUTION_TEXT = '이벤트 정보 출처: 인벤 우마무스메 이벤트 선택지 검색기';

export interface KrOwnerEvents {
  ownerId: string;
  invenName: string;
  /** 서포트 유형(인벤 data-type), 육성마는 null */
  invenType: number | null;
  commonEventIds: string[];
  events: TrainingEvent[];
}

export interface KrEventsSource {
  schemaVersion: 1;
  kind: 'chara' | 'support' | 'common';
  source: { name: string; url: string; checkedAt: string };
  attribution: { text: string; url: string; checkedAt: string };
  items: KrOwnerEvents[];
}

export interface CollectInvenOptions {
  refresh?: boolean;
  refreshAll?: boolean;
  offline?: boolean;
  cacheDir?: string;
  outDir?: string;
}

/** 소유자 하나를 한 줄로 쓰는 직렬화(diff가 소유자 단위로 보이고 크기도 작다). 결정적 */
export function stringifySource(src: KrEventsSource): string {
  const { items, ...head } = src;
  const headJson = JSON.stringify(head, null, 2).replace(/\n}$/, '');
  return `${headJson},\n  "items": [\n${items.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]\n}\n`;
}

export function normalizeInven(raw: InvenRaw, legacyDir = LEGACY_DATA): { chara: KrOwnerEvents[]; support: KrOwnerEvents[]; common: KrOwnerEvents; variants: string[] } {
  const commonRaw = [...raw.common.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const commonEvents = normalizeEvents(commonRaw, 'g', '0');
  const commonByKey = new Map(commonEvents.map((e) => [eventKey(e), e]));
  const variants: string[] = [];

  const chara = raw.list.umamusume.map((it): KrOwnerEvents => {
    const events = normalizeEvents(raw.umamusume.get(it.code)?.events ?? [], 'c', it.code);
    const split = splitCommon(events, commonByKey);
    variants.push(...split.variants.map((n) => `${it.code} ${n}`));
    return { ownerId: it.code, invenName: it.name, invenType: null, commonEventIds: split.commonIds, events: split.own };
  });

  const support = raw.list.supportCard.map((it): KrOwnerEvents => {
    let events = normalizeEvents(raw.supportCard.get(it.code)?.events ?? [], 's', it.code);
    const legacyFile = path.join(legacyDir, 'supports', `${it.code}.json`);
    if (fs.existsSync(legacyFile)) events = linkJpRefs(events, legacyEventSummaries(readJson(legacyFile)));
    return { ownerId: it.code, invenName: it.name, invenType: it.supportType, commonEventIds: [], events };
  });

  return {
    chara,
    support,
    common: { ownerId: '0', invenName: '공통 이벤트', invenType: null, commonEventIds: [], events: commonEvents },
    variants,
  };
}

/** 캐시 항목 중 가장 늦게 받은 날(KST) = 확인일 */
function checkedAtOf(raw: InvenRaw): string {
  let max = raw.listFetchedAt;
  for (const m of [raw.umamusume, raw.supportCard]) for (const v of m.values()) if (v.fetchedAt > max) max = v.fetchedAt;
  for (const s of raw.searches) if (s.fetchedAt > max) max = s.fetchedAt;
  return isoToKstDate(max);
}

export async function collectInvenEvents(opts: CollectInvenOptions = {}): Promise<void> {
  if (!opts.offline && process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
    console.warn('참고: 프록시 환경이면 NODE_USE_ENV_PROXY=1 을 함께 지정해야 fetch가 프록시를 쓴다');
  }
  const cache = new InvenCache({ dir: opts.cacheDir, online: !opts.offline, refresh: opts.refresh, refreshAll: opts.refreshAll, log: console.log });
  const raw = await fetchInven(cache, (m) => console.log(`inven: ${m}`));
  const checkedAt = checkedAtOf(raw);
  const norm = normalizeInven(raw);

  const outDir = opts.outDir ?? KR_EVENTS_DIR;
  const source = { name: '인벤 우마무스메 이벤트 선택지 검색기', url: INVEN_PAGE, checkedAt };
  const attribution = { text: ATTRIBUTION_TEXT, url: INVEN_PAGE, checkedAt };
  const write = (kind: KrEventsSource['kind'], items: KrOwnerEvents[]) =>
    writeFile(path.join(outDir, `${kind}.json`), stringifySource({ schemaVersion: 1, kind, source, attribution, items }));
  write('chara', norm.chara);
  write('support', norm.support);
  write('common', [norm.common]);

  const catalog = {
    cards: readJson(path.join(GENERATED, 'cards.json')).items,
    supports: readJson(path.join(GENERATED, 'supports.json')).items,
    skills: readJson(path.join(GENERATED, 'skills/index.json')).items,
  };
  const report = buildReport(raw, norm, catalog, checkedAt);
  writeFile(path.join(outDir, 'REPORT.md'), report.markdown);
  console.log(report.summary);
  console.log(`training-events(inven): → ${path.relative(process.cwd(), outDir)} (이번 실행 요청 ${cache.requests}건)`);
}
