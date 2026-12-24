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
import { fetchInven, mergeSearchEvents, type InvenRaw } from './fetch';
import {
  eventKey,
  legacyEventSummaries,
  linkJpRefsDetailed,
  fillJpHints,
  resolveSkillNames,
  normalizeEvents,
  splitCommon,
} from './normalize';
import { buildReport } from './report';
import {
  applySkillIdOverrides,
  applyTitleOverrides,
  EventOverridesFile,
  type SkillIdOverride,
  type TitleOverride,
} from './overrides';
import type { JpFixStats, KrEventsSource, KrOwnerEvents, NormalizedInven } from './types';

export type { JpFixStats, KrEventsSource, KrOwnerEvents, NormalizedInven } from './types';

export const KR_EVENTS_DIR = path.join(SOURCES, 'training-events-kr');
/** 앱 안에 그대로 보여 줄 출처 문구(총괄 지정, 2026-12-10) */
const ATTRIBUTION_TEXT = '이벤트 데이터: 인벤 우마무스메 DB';

export interface CollectInvenOptions {
  refresh?: boolean;
  refreshAll?: boolean;
  offline?: boolean;
  cacheDir?: string;
  outDir?: string;
}

/** 소유자 하나를 한 줄로 쓰는 직렬화(diff가 소유자 단위로 보이고 크기도 작다). 결정적 */
function stringifySource(src: KrEventsSource): string {
  const { items, ...head } = src;
  const headJson = JSON.stringify(head, null, 2).replace(/\n}$/, '');
  return `${headJson},\n  "items": [\n${items.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]\n}\n`;
}

/** skills: 카탈로그 스킬(id·한국어 이름). 링크 없는 힌트의 id 찾기와 일본어 보정 힌트 이름에 쓴다 */
export function normalizeInven(
  raw: InvenRaw,
  skills: { id: string; name: string }[],
  legacyDir = LEGACY_DATA,
  overrides: SkillIdOverride[] = [],
  titles: readonly TitleOverride[] = [],
): NormalizedInven {
  const usedTitles = new Set<TitleOverride>();
  const usedOverrides = new Set<number>();
  const skillName = new Map(skills.map((x) => [x.id, x.name]));
  // 이름이 정확히 하나인 스킬만(동명 스킬은 id를 정할 수 없음)
  const nameCount = new Map<string, number>();
  for (const x of skills) nameCount.set(x.name, (nameCount.get(x.name) ?? 0) + 1);
  const idByName = new Map(
    skills.filter((x) => nameCount.get(x.name) === 1).map((x) => [x.name, x.id]),
  );
  const jp: JpFixStats = {
    linked: { tokens: 0, step: 0, elimination: 0 },
    filledHints: 0,
    resolvedNames: 0,
  };
  const resolve = (events: TrainingEvent[], kind: SkillIdOverride['kind'], ownerId: string) => {
    const r = resolveSkillNames(events, idByName);
    jp.resolvedNames += r.resolved;
    const fixed = applySkillIdOverrides(r.events, kind, ownerId, overrides, usedOverrides);
    return kind === 'common'
      ? fixed
      : applyTitleOverrides(fixed, kind, ownerId, titles, usedTitles);
  };

  const commonRaw = [...raw.common.values()].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  const commonEvents = resolve(normalizeEvents(commonRaw, 'g', '0'), 'common', '0');
  const commonByKey = new Map(commonEvents.map((e) => [eventKey(e), e]));
  const variants: string[] = [];
  const searchFilled: string[] = [];
  /** 상세 이벤트 + 검색에만 있는 이벤트(보충 기록) */
  const withSearch = (kind: 'umamusume' | 'supportCard', code: string) => {
    const detail = (kind === 'umamusume' ? raw.umamusume : raw.supportCard).get(code)?.events ?? [];
    const m = mergeSearchEvents(detail, raw.searchOwners?.[kind].get(code));
    for (const n of m.added) searchFilled.push(`${kind === 'umamusume' ? 'c' : 's'}${code} ${n}`);
    return m.events;
  };

  const chara = raw.list.umamusume.map((it): KrOwnerEvents => {
    const events = resolve(
      normalizeEvents(withSearch('umamusume', it.code), 'c', it.code),
      'chara',
      it.code,
    );
    const split = splitCommon(events, commonByKey);
    variants.push(...split.variants.map((n) => `${it.code} ${n}`));
    return {
      ownerId: it.code,
      invenName: it.name,
      invenType: null,
      commonEventIds: split.commonIds,
      events: split.own,
    };
  });

  const support = raw.list.supportCard.map((it): KrOwnerEvents => {
    let events = resolve(
      normalizeEvents(withSearch('supportCard', it.code), 's', it.code),
      'support',
      it.code,
    );
    const legacyFile = path.join(legacyDir, 'supports', `${it.code}.json`);
    if (fs.existsSync(legacyFile)) {
      const legacy = readJson(legacyFile);
      const linked = linkJpRefsDetailed(events, legacyEventSummaries(legacy), it.code);
      for (const m of linked.methods.values()) jp.linked[m]++;
      const filled = fillJpHints(linked.events, legacy, (id) => skillName.get(id));
      jp.filledHints += filled.filled;
      events = filled.events;
    }
    return {
      ownerId: it.code,
      invenName: it.name,
      invenType: it.supportType,
      commonEventIds: [],
      events,
    };
  });

  const stale = overrides.filter((_, i) => !usedOverrides.has(i));
  if (stale.length)
    throw new Error(
      `적용할 곳을 못 찾은 보정(overrides.json): ${stale.map((o) => `${o.kind} ${o.ownerIds.join('/')} "${o.event}" #${o.choice} ${o.fromSkillId}`).join(', ')}`,
    );
  const staleTitles = titles.filter((x) => !usedTitles.has(x));
  if (staleTitles.length)
    throw new Error(
      `적용할 곳을 못 찾은 제목 보정(overrides.json): ${staleTitles.map((o) => `${o.kind} ${o.ownerId} "${o.from}"`).join(', ')}`,
    );
  return {
    chara,
    support,
    common: {
      ownerId: '0',
      invenName: '공통 이벤트',
      invenType: null,
      commonEventIds: [],
      events: commonEvents,
    },
    variants,
    jp,
    searchFilled,
  };
}

/** 캐시 항목 중 가장 늦게 받은 날(KST) = 확인일 */
function checkedAtOf(raw: InvenRaw): string {
  let max = raw.listFetchedAt;
  for (const m of [raw.umamusume, raw.supportCard])
    for (const v of m.values()) if (v.fetchedAt > max) max = v.fetchedAt;
  for (const s of raw.searches) if (s.fetchedAt > max) max = s.fetchedAt;
  return isoToKstDate(max);
}

export async function collectInvenEvents(opts: CollectInvenOptions = {}): Promise<void> {
  if (!opts.offline && process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
    console.warn(
      '참고: 프록시 환경이면 NODE_USE_ENV_PROXY=1 을 함께 지정해야 fetch가 프록시를 쓴다',
    );
  }
  const cache = new InvenCache({
    dir: opts.cacheDir,
    online: !opts.offline,
    refresh: opts.refresh,
    refreshAll: opts.refreshAll,
    log: console.log,
  });
  const raw = await fetchInven(cache, (m) => console.log(`inven: ${m}`));
  const checkedAt = checkedAtOf(raw);
  const catalog = {
    cards: readJson(path.join(GENERATED, 'cards.json')).items,
    supports: readJson(path.join(GENERATED, 'supports.json')).items,
    skills: readJson(path.join(GENERATED, 'skills/index.json')).items,
  };
  const overridesFile = path.join(KR_EVENTS_DIR, 'overrides.json');
  const overrides = fs.existsSync(overridesFile)
    ? EventOverridesFile.parse(readJson(overridesFile))
    : { skillIds: [], titles: [] };
  const norm = normalizeInven(
    raw,
    catalog.skills,
    LEGACY_DATA,
    overrides.skillIds,
    overrides.titles,
  );

  const outDir = opts.outDir ?? KR_EVENTS_DIR;
  const source = { name: '인벤 우마무스메 이벤트 선택지 검색기', url: INVEN_PAGE, checkedAt };
  const attribution = { text: ATTRIBUTION_TEXT, url: INVEN_PAGE, checkedAt };
  const write = (kind: KrEventsSource['kind'], items: KrOwnerEvents[]) =>
    writeFile(
      path.join(outDir, `${kind}.json`),
      stringifySource({ schemaVersion: 1, kind, source, attribution, items }),
    );
  write('chara', norm.chara);
  write('support', norm.support);
  write('common', [norm.common]);

  const report = buildReport(raw, norm, catalog, checkedAt);
  writeFile(path.join(outDir, 'REPORT.md'), report.markdown);
  console.log(report.summary);
  console.log(
    `training-events(inven): → ${path.relative(process.cwd(), outDir)} (이번 실행 요청 ${cache.requests}건)`,
  );
}
