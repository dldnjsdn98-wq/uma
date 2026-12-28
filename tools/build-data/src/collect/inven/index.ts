/**
 * collect training-events --source inven
 *
 *   pnpm --filter @uma/build-data collect -- training-events --source inven [--refresh-all | --offline]
 *
 * - 기본: 목록을 새로 받아 저장소(sources/training-events-kr)에 없는 주인만 받아 더한다. 캐시가 없어도 된다.
 * - `--refresh-all`: 위에 더해 전부 다시 받아 있던 주인이 바뀐 것을 알린다. 있던 주인은 고치지 않는다.
 * - `--offline`: 네트워크 없이 캐시로 전부 다시 만든다(파서·보정을 고친 뒤). 모든 주인의 캐시가 있어야 한다.
 * 어느 쪽이든 저장소에 있던 것이 줄어들면 쓰지 않고 멈춘다(./merge.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TrainingEvent } from '@uma/schema/data';
import { isoToKstDate } from '@uma/data/server-date';
import { GENERATED, LEGACY_DATA, SOURCES } from '../../paths';
import { readJson, writeFile } from '../../util';
import { DEFAULT_CACHE, InvenCache, INVEN_PAGE } from './client';
import { fetchInven, fetchOwners, mergeSearchEvents, type InvenRaw } from './fetch';
import { parseInvenList } from './list';
import { hasEvents, lostItems, newOwnersOf, ownerChanges, type SourceKind } from './merge';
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
  applyLineOverrides,
  applySkillIdOverrides,
  applyTitleOverrides,
  EventOverridesFile,
  type LineOverride,
  type SkillIdOverride,
  type TitleOverride,
} from './overrides';
import type { JpFixStats, KrEventsSource, KrOwnerEvents, NormalizedInven } from './types';

export type { JpFixStats, KrEventsSource, KrOwnerEvents, NormalizedInven } from './types';

export const KR_EVENTS_DIR = path.join(SOURCES, 'training-events-kr');
/** 앱 안에 그대로 보여 줄 출처 문구(총괄 지정, 2026-12-10) */
const ATTRIBUTION_TEXT = '이벤트 데이터: 인벤 우마무스메 DB';

export interface CollectInvenOptions {
  refreshAll?: boolean;
  offline?: boolean;
  cacheDir?: string;
  /** 지킬 수집 결과가 있는 곳(기본: 저장소) */
  baseDir?: string;
  outDir?: string;
}

/** 소유자 하나를 한 줄로 쓰는 직렬화(diff가 소유자 단위로 보이고 크기도 작다). 결정적 */
function stringifySource(src: KrEventsSource): string {
  const { items, ...head } = src;
  const headJson = JSON.stringify(head, null, 2).replace(/\n}$/, '');
  return `${headJson},\n  "items": [\n${items.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]\n}\n`;
}

interface NormalizeOptions {
  /** 게임 화면과 다른 줄 보정 */
  lines?: readonly LineOverride[];
  /** 이미 있는 공통 이벤트. 주면 raw.common 대신 쓴다(새 주인만 더할 때) */
  common?: TrainingEvent[];
  /** 적용할 곳을 못 찾은 보정을 받는다. 없으면 오류로 멈춘다 */
  onStale?: (message: string) => void;
}

/** skills: 카탈로그 스킬(id·한국어 이름). 링크 없는 힌트의 id 찾기와 일본어 보정 힌트 이름에 쓴다 */
export function normalizeInven(
  raw: InvenRaw,
  skills: { id: string; name: string }[],
  legacyDir = LEGACY_DATA,
  overrides: SkillIdOverride[] = [],
  titles: readonly TitleOverride[] = [],
  { common, onStale, lines = [] }: NormalizeOptions = {},
): NormalizedInven {
  const usedTitles = new Set<TitleOverride>();
  const usedLines = new Set<LineOverride>();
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
  const commonEvents =
    common ??
    resolve(
      normalizeEvents(applyLineOverrides(commonRaw, 'common', '0', lines, usedLines), 'g', '0'),
      'common',
      '0',
    );
  const commonByKey = new Map(commonEvents.map((e) => [eventKey(e), e]));
  const variants: string[] = [];
  const searchFilled: string[] = [];
  /** 상세 이벤트 + 검색에만 있는 이벤트(보충 기록) */
  const withSearch = (kind: 'umamusume' | 'supportCard', code: string) => {
    const detail = (kind === 'umamusume' ? raw.umamusume : raw.supportCard).get(code)?.events ?? [];
    const m = mergeSearchEvents(detail, raw.searchOwners?.[kind].get(code));
    for (const n of m.added) searchFilled.push(`${kind === 'umamusume' ? 'c' : 's'}${code} ${n}`);
    const owner = kind === 'umamusume' ? 'chara' : 'support';
    return applyLineOverrides(m.events, owner, code, lines, usedLines);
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

  const reportStale =
    onStale ??
    ((message: string) => {
      throw new Error(message);
    });
  const stale = overrides.filter((_, i) => !usedOverrides.has(i));
  if (stale.length)
    reportStale(
      `적용할 곳을 못 찾은 보정(overrides.json): ${stale.map((o) => `${o.kind} ${o.ownerIds.join('/')} "${o.event}" #${o.choice} ${o.fromSkillId}`).join(', ')}`,
    );
  const staleTitles = titles.filter((x) => !usedTitles.has(x));
  if (staleTitles.length)
    reportStale(
      `적용할 곳을 못 찾은 제목 보정(overrides.json): ${staleTitles.map((o) => `${o.kind} ${o.ownerId} "${o.from}"`).join(', ')}`,
    );
  // 공통 이벤트를 새로 만들지 않을 때는 공통 보정을 적용할 곳이 없을 수 있다
  const staleLines = lines.filter((x) => !usedLines.has(x) && !(common && x.kind === 'common'));
  if (staleLines.length)
    reportStale(
      `적용할 곳을 못 찾은 줄 보정(overrides.json): ${staleLines.map((o) => `${o.kind} ${o.ownerIds.join('/')} "${o.event}"`).join(', ')}`,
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

type Owners = Record<SourceKind, KrOwnerEvents[]>;
interface Base extends Owners {
  /** 파일 전체를 확인한 날. 새 주인을 더해도 바뀌지 않는다(있던 주인은 다시 확인하지 않았다) */
  checkedAt: string;
}
const KINDS = ['chara', 'support', 'common'] as const;

function readBase(dir: string): Base {
  const [chara, support, common] = (['chara', 'support', 'common'] as const).map(
    (k) => readJson(path.join(dir, `${k}.json`)) as KrEventsSource,
  ) as [KrEventsSource, KrEventsSource, KrEventsSource];
  return {
    chara: chara.items,
    support: support.items,
    common: common.items,
    checkedAt: common.source.checkedAt,
  };
}

function writeSource(dir: string, kind: SourceKind, items: KrOwnerEvents[], checkedAt: string) {
  const source = { name: '인벤 우마무스메 이벤트 선택지 검색기', url: INVEN_PAGE, checkedAt };
  const attribution = { text: ATTRIBUTION_TEXT, url: INVEN_PAGE, checkedAt };
  writeFile(
    path.join(dir, `${kind}.json`),
    stringifySource({ schemaVersion: 1, kind, source, attribution, items }),
  );
}

/** 저장소에 있던 것이 하나라도 없어지면 아무것도 쓰지 않고 멈춘다 */
function assertNothingLost(before: Owners, after: Owners): void {
  const lost = KINDS.flatMap((k) => lostItems(k, before[k], after[k]));
  if (lost.length)
    throw new Error(
      `저장소에 있던 이벤트가 줄어들어 멈췄습니다(쓰지 않음). 없어지는 것 ${lost.length}건:\n  ${lost.join('\n  ')}`,
    );
}

export async function collectInvenEvents(opts: CollectInvenOptions = {}): Promise<void> {
  if (!opts.offline && process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
    console.warn(
      '참고: 프록시 환경이면 NODE_USE_ENV_PROXY=1 을 함께 지정해야 fetch가 프록시를 쓴다',
    );
  }
  const base = readBase(opts.baseDir ?? KR_EVENTS_DIR);
  const outDir = opts.outDir ?? KR_EVENTS_DIR;
  const overrides = EventOverridesFile.parse(readJson(path.join(KR_EVENTS_DIR, 'overrides.json')));
  const ctx: CollectContext = { opts, base, outDir, overrides };
  if (opts.offline) await rebuildFromCache(ctx);
  else {
    await addNewOwners(ctx);
    if (opts.refreshAll) await reportChanges(ctx);
  }
}

interface CollectContext {
  opts: CollectInvenOptions;
  base: Base;
  outDir: string;
  overrides: EventOverridesFile;
}

const catalogSkills = () => readJson(path.join(GENERATED, 'skills/index.json')).items;
const say = (m: string) => console.log(`inven: ${m}`);

const withDate = (o: KrOwnerEvents, checkedAt: string | undefined): KrOwnerEvents =>
  checkedAt ? { ...o, checkedAt } : o;

/** 캐시로 전부 다시 만든다 */
async function rebuildFromCache({ opts, base, outDir, overrides }: CollectContext): Promise<void> {
  const cache = new InvenCache({ dir: opts.cacheDir, online: false, log: console.log });
  const raw = await fetchInven(cache, say);
  const { checkedAt } = base;
  const catalog = {
    cards: readJson(path.join(GENERATED, 'cards.json')).items,
    supports: readJson(path.join(GENERATED, 'supports.json')).items,
    skills: catalogSkills(),
  };
  const stale: string[] = [];
  const norm = normalizeInven(
    raw,
    catalog.skills,
    LEGACY_DATA,
    overrides.skillIds,
    overrides.titles,
    { onStale: (m) => stale.push(m), lines: overrides.lines },
  );
  /** 있던 주인의 순서와 확인일을 지키고, 이벤트가 없는 새 주인은 뺀다 */
  const keepDates = (kind: 'chara' | 'support'): KrOwnerEvents[] => {
    const known = new Map(base[kind].map((o) => [o.ownerId, o.checkedAt]));
    const order = [...known.keys()];
    const rank = (o: KrOwnerEvents) => (known.has(o.ownerId) ? order.indexOf(o.ownerId) : Infinity);
    return norm[kind]
      .filter((o) => hasEvents(o) || known.has(o.ownerId))
      .map((o) => ({ o: withDate(o, known.get(o.ownerId)), at: rank(o) }))
      .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
      .map((x) => x.o);
  };
  const next: Owners = {
    chara: keepDates('chara'),
    support: keepDates('support'),
    common: [norm.common],
  };
  // 이벤트가 빠지면 보정할 곳도 없어진다. 무엇이 빠졌는지를 먼저 알린다
  assertNothingLost(base, next);
  if (stale.length) throw new Error(stale.join('\n'));
  for (const k of KINDS) writeSource(outDir, k, next[k], checkedAt);

  const report = buildReport(raw, norm, catalog, checkedAt);
  writeFile(path.join(outDir, 'REPORT.md'), report.markdown);
  console.log(report.summary);
  console.log(`training-events(inven): → ${path.relative(process.cwd(), outDir)}`);
}

/** 저장소에 없는 주인만 받아 더한다. 있던 주인은 요청하지도 고치지도 않는다 */
async function addNewOwners({ opts, base, outDir, overrides }: CollectContext): Promise<void> {
  // 새 주인은 늘 새로 받는다: 출시 전에 받아 둔 빈 응답이 캐시에 남아 있을 수 있다
  const cache = new InvenCache({ dir: opts.cacheDir, refreshAll: true, log: console.log });
  const listEntry = await cache.listPage();
  const list = parseInvenList(listEntry.response);
  const fresh = newOwnersOf(list, base);
  say(
    `목록: 육성마 ${list.umamusume.length}(새로 ${fresh.umamusume.length}), 서포트 ${list.supportCard.length}(새로 ${fresh.supportCard.length})`,
  );
  if (!fresh.umamusume.length && !fresh.supportCard.length) {
    say('새 주인이 없어 저장소를 그대로 둡니다');
    return;
  }

  const raw = await fetchOwners(cache, fresh, listEntry.fetchedAt, say);
  const ids = {
    chara: new Set(fresh.umamusume.map((x) => x.code)),
    support: new Set(fresh.supportCard.map((x) => x.code)),
  };
  const norm = normalizeInven(
    raw,
    catalogSkills(),
    LEGACY_DATA,
    overrides.skillIds.filter(
      (o) => o.kind !== 'common' && o.ownerIds.some((id) => ids[o.kind as 'chara'].has(id)),
    ),
    overrides.titles.filter((o) => ids[o.kind].has(o.ownerId)),
    {
      common: base.common[0]!.events,
      lines: overrides.lines.filter(
        (o) => o.kind === 'common' || o.ownerIds.some((id) => ids[o.kind as 'chara'].has(id)),
      ),
    },
  );
  const today = checkedAtOf(raw);
  const dated = (items: KrOwnerEvents[]) => items.filter(hasEvents).map((o) => withDate(o, today));
  const added = { chara: dated(norm.chara), support: dated(norm.support) };
  const next: Owners = {
    chara: [...base.chara, ...added.chara],
    support: [...base.support, ...added.support],
    common: base.common,
  };
  assertNothingLost(base, next);
  for (const kind of ['chara', 'support'] as const) {
    const label = kind === 'chara' ? '육성마' : '서포트';
    for (const o of norm[kind])
      say(
        hasEvents(o)
          ? `새 ${label} ${o.ownerId} ${o.invenName}: 이벤트 ${o.events.length}개, 공통 ${o.commonEventIds.length}개`
          : `새 ${label} ${o.ownerId} ${o.invenName}: 아직 이벤트가 없어 넣지 않음`,
      );
    if (added[kind].length) writeSource(outDir, kind, next[kind], base.checkedAt);
  }
  if (added.support.length)
    say(
      `인벤에는 선택지 없는 이벤트가 없습니다. 이어서: collect choiceless-events --owners ${added.support.map((o) => o.ownerId).join(',')}`,
    );
}

/** 전부 다시 받아 있던 주인이 바뀐 것을 알린다. 원래 캐시는 건드리지 않도록 따로 받아 둔다 */
async function reportChanges({ opts, base, overrides }: CollectContext): Promise<void> {
  const dir = `${opts.cacheDir ?? DEFAULT_CACHE}-latest`;
  const cache = new InvenCache({ dir, refreshAll: true, log: console.log });
  const raw = await fetchInven(cache, say);
  const lines: string[] = [];
  const norm = normalizeInven(
    raw,
    catalogSkills(),
    LEGACY_DATA,
    overrides.skillIds,
    overrides.titles,
    { onStale: (m) => lines.push(m), lines: overrides.lines },
  );
  lines.push(
    ...ownerChanges('chara', base.chara, norm.chara),
    ...ownerChanges('support', base.support, norm.support),
    ...ownerChanges('common', base.common, [norm.common]),
  );
  const file = path.join(dir, 'CHANGES.md');
  writeFile(
    file,
    `# 있던 주인이 인벤에서 바뀐 것 (${checkedAtOf(raw)}, 저장소는 고치지 않음)\n\n${lines.map((l) => `- ${l}`).join('\n') || '- 없음'}\n`,
  );
  say(`있던 주인이 바뀐 것 ${lines.length}건(저장소는 고치지 않음) → ${file}`);
}
