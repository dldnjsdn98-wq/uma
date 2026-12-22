/** 수집 리포트(건수·파싱 성공률·ID 대조·일본어 연결). 결정적 출력(시각 없음, 확인일만). */
import type { InvenRaw } from './fetch';
import type { KrOwnerEvents, NormalizedInven } from './types';
import {
  checkOwner,
  checkSkill,
  type CatalogEntry,
  type OwnerStatus,
  type SkillStatus,
} from './id-check';
import { parseChoiceHtml, parseRewardLine, rewardLines } from './reward-parser';

interface Catalog {
  cards: (CatalogEntry & { dates?: { krDate: string | null } })[];
  supports: (CatalogEntry & { dates?: { krDate: string | null } })[];
  skills: { id: string; name: string }[];
}

const pct = (a: number, b: number): string => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

interface ParseStats {
  lines: number;
  parsed: number;
  raw: number;
  branches: number;
  rawTexts: Map<string, number>;
}

/** 원문 전체의 보상 줄 수와 미해석(raw) 수를 센다. 분기 머리만 있는 줄은 따로 센다 */
function parseStats(raw: InvenRaw): ParseStats {
  const st: ParseStats = { lines: 0, parsed: 0, raw: 0, branches: 0, rawTexts: new Map() };
  const all = [
    ...[...raw.umamusume.values()].flatMap((d) => d.events ?? []),
    ...[...raw.supportCard.values()].flatMap((d) => d.events ?? []),
    ...raw.common.values(),
  ];
  for (const e of all) {
    e.content.forEach((html, i) => {
      const { choice } = parseChoiceHtml(html, i);
      if (!choice) return; // (이벤트 발생 조건)
      for (const line of rewardLines(html)) {
        const p = parseRewardLine(line);
        if (!p.text) continue;
        if (p.branch !== undefined && !p.rewards) st.branches++;
        else st.lines++;
      }
      for (const o of choice.outcomes) {
        for (const t of o.raw) st.rawTexts.set(t, (st.rawTexts.get(t) ?? 0) + 1);
        st.raw += o.raw.length;
      }
    });
  }
  st.parsed = st.lines - st.raw;
  return st;
}

type Print = (line?: string) => void;
type InvenKind = 'umamusume' | 'supportCard';

/** 대조 결과: 상태 → 항목 */
type CheckStatus = OwnerStatus | SkillStatus;
interface CheckRow {
  id: string;
  inven: string;
  catalog: string;
}
type CheckResult = Map<CheckStatus, CheckRow[]>;

const countOf = (m: CheckResult, k: CheckStatus) => m.get(k)!.length;
const total = (m: CheckResult) => [...m.values()].reduce((a, b) => a + b.length, 0);
/** 카탈로그에 id가 있는 비율 */
const idRate = (m: CheckResult) => pct(total(m) - countOf(m, 'unknownId'), total(m));

/** 상세 수집에 실패했거나 이벤트가 없는 목록 항목 */
const missingOwners = (raw: InvenRaw, kind: InvenKind) =>
  raw.list[kind].filter((it) => {
    const d = raw[kind].get(it.code);
    return !d || d.events === null || d.events.length === 0;
  });

/** 이벤트·선택지 수 */
const countEvents = (owners: KrOwnerEvents[]) => ({
  events: owners.reduce((n, o) => n + o.events.length, 0),
  choices: owners.reduce((n, o) => n + o.events.reduce((m, e) => m + e.choices.length, 0), 0),
});

function checkOwners(
  owners: KrOwnerEvents[],
  entries: Catalog['cards'],
  checkedAt: string,
): { res: CheckResult; absent: Catalog['cards'] } {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const res: CheckResult = new Map([
    ['match', []],
    ['nameMismatch', []],
    ['unknownId', []],
  ]);
  for (const o of owners) {
    const e = byId.get(o.ownerId);
    res.get(checkOwner(o.invenName, e))!.push({
      id: o.ownerId,
      inven: o.invenName,
      catalog: e ? `${e.title ?? ''} ${e.name ?? '(미번역)'}`.trim() : '',
    });
  }
  const inInven = new Set(owners.map((o) => o.ownerId));
  const absent = entries.filter(
    (e) => e.dates?.krDate && e.dates.krDate <= checkedAt && !inInven.has(e.id),
  );
  return { res, absent };
}

/** 보상에 나온 스킬(id마다 첫 이름)을 카탈로그 이름과 대조 */
function checkSkills(norm: NormalizedInven, skills: Catalog['skills']): CheckResult {
  const skillNames = new Map(skills.map((s) => [s.id, s.name]));
  const skillRefs = new Map<string, string>();
  for (const o of [...norm.chara, ...norm.support, norm.common])
    for (const e of o.events)
      for (const c of e.choices)
        for (const oc of c.outcomes)
          for (const r of oc.rewards)
            if (
              (r.type === 'skillHint' || r.type === 'skill') &&
              r.skillId &&
              !skillRefs.has(r.skillId)
            )
              skillRefs.set(r.skillId, r.nameKo);
  const skillRes: CheckResult = new Map([
    ['match', []],
    ['nameMismatch', []],
    ['unknownId', []],
  ]);
  for (const [skillId, nameKo] of [...skillRefs].sort((a, b) => cmp(a[0], b[0])))
    skillRes
      .get(checkSkill({ skillId, nameKo }, skillNames))!
      .push({ id: skillId, inven: nameKo, catalog: skillNames.get(skillId) ?? '' });
  return skillRes;
}

function missLine(p: Print, label: string, list: { code: string; name: string }[]): void {
  if (!list.length) p(`- ${label} 누락: 0`);
  else
    p(
      `- ${label} 이벤트 없음·실패 ${list.length}: ${list.map((x) => `${x.code} ${x.name}`).join(', ')}`,
    );
}

function listSection(p: Print, title: string, rows: CheckRow[], withCatalog: boolean): void {
  p(`### ${title} (${rows.length})`);
  p();
  if (!rows.length) {
    p('없음');
    p();
    return;
  }
  p(withCatalog ? '| id | 인벤 | 카탈로그 |' : '| id | 인벤 |');
  p(withCatalog ? '|---|---|---|' : '|---|---|');
  for (const r of rows)
    p(withCatalog ? `| ${r.id} | ${r.inven} | ${r.catalog} |` : `| ${r.id} | ${r.inven} |`);
  p();
}

function absentSection(p: Print, title: string, list: Catalog['cards']): void {
  p(`### ${title} (${list.length})`);
  p();
  p(
    list.length
      ? list
          .map((e) => `${e.id} ${e.title ?? ''} ${e.name ?? '(미번역)'}`.replace(/\s+/g, ' '))
          .join(', ')
      : '없음',
  );
  p();
}

function writeCounts(
  p: Print,
  raw: InvenRaw,
  norm: NormalizedInven,
  missing: Record<InvenKind, { code: string; name: string }[]>,
): void {
  const { umamusume: missU, supportCard: missS } = missing;
  const sc = countEvents(norm.chara);
  const ss = countEvents(norm.support);
  const sg = countEvents([norm.common]);
  const commonRefs = norm.chara.reduce((n, o) => n + o.commonEventIds.length, 0);
  p('## 1. 수집 건수');
  p();
  p('| 구분 | 목록 | 상세 수집 | 이벤트 없음·실패 | 이벤트 | 선택지 |');
  p('|---|---|---|---|---|---|');
  p(
    `| 육성마 | ${raw.list.umamusume.length} | ${raw.umamusume.size} | ${missU.length} | ${sc.events} (+공통 참조 ${commonRefs}) | ${sc.choices} |`,
  );
  p(
    `| 서포트 | ${raw.list.supportCard.length} | ${raw.supportCard.size} | ${missS.length} | ${ss.events} | ${ss.choices} |`,
  );
  p(`| 공통 | — | 검색 ${raw.searches.length}회 | — | ${sg.events} | ${sg.choices} |`);
  p();
  missLine(p, '육성마', missU);
  missLine(p, '서포트', missS);
  p(
    `- 공통 이벤트: 육성마 상세에 섞여 나오는 공통 이벤트는 검색 API(type=common)로 확인해 \`events/common.json\`으로 분리했다. 육성마 파일은 \`commonEventIds\`로 가리킨다.`,
  );
  p(
    norm.searchFilled.length
      ? `- 상세 API에 없고 검색 결과에만 있어 보충한 이벤트 ${norm.searchFilled.length}건: ${norm.searchFilled.slice(0, 30).join(', ')}${norm.searchFilled.length > 30 ? ' …' : ''}`
      : '- 상세 API에 없고 검색 결과에만 있는 이벤트: 0건(검색 대조)',
  );
  if (norm.variants.length)
    p(
      `- 공통 이벤트와 이름은 같지만 내용이 달라 캐릭터 쪽에 남긴 것 ${norm.variants.length}건: ${norm.variants.slice(0, 20).join(', ')}${norm.variants.length > 20 ? ' …' : ''}`,
    );
  p();
}

function writeParsing(p: Print, st: ParseStats): void {
  p('## 2. 보상 문구 파싱');
  p();
  p('| 보상 줄 | 해석 | raw(미해석) | 성공률 | 분기 머리 줄(제외) |');
  p('|---|---|---|---|---|');
  p(`| ${st.lines} | ${st.parsed} | ${st.raw} | ${pct(st.parsed, st.lines)} | ${st.branches} |`);
  p();
  const topRaw = [...st.rawTexts].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]));
  if (topRaw.length) {
    p(
      `미해석 문구(서로 다른 ${topRaw.length}종, 많은 순 상위 40). 산출물의 \`outcomes[].raw\`에 원문으로 남아 있다.`,
    );
    p();
    p('| 건수 | 문구 |');
    p('|---|---|');
    for (const [t, n] of topRaw.slice(0, 40)) p(`| ${n} | ${t.replace(/\|/g, '\\|')} |`);
    p();
  }
}

function writeIdCheck(
  p: Print,
  cardRes: ReturnType<typeof checkOwners>,
  supRes: ReturnType<typeof checkOwners>,
  skillRes: CheckResult,
): void {
  p('## 3. ID 대조');
  p();
  p(
    '| 대상 | 대조 수 | id·이름 일치 | id 일치·이름 다름 | 카탈로그에 id 없음 | id 일치율 | 이름까지 일치율 |',
  );
  p('|---|---|---|---|---|---|---|');
  for (const [label, m] of [
    ['육성마(cards)', cardRes.res],
    ['서포트(supports)', supRes.res],
    ['스킬(skills)', skillRes],
  ] as const) {
    const t = total(m);
    p(
      `| ${label} | ${t} | ${countOf(m, 'match')} | ${countOf(m, 'nameMismatch')} | ${countOf(m, 'unknownId')} | ${idRate(m)} | ${pct(countOf(m, 'match'), t)} |`,
    );
  }
  p();
  p('불일치는 산출에서 빼지 않고 build가 `idCheck.status`로 플래그를 단다(스킬은 build 경고).');
  p();
  listSection(p, '육성마: 카탈로그에 id 없음', cardRes.res.get('unknownId')!, false);
  listSection(p, '육성마: 이름 다름', cardRes.res.get('nameMismatch')!, true);
  listSection(p, '서포트: 카탈로그에 id 없음', supRes.res.get('unknownId')!, false);
  listSection(p, '서포트: 이름 다름', supRes.res.get('nameMismatch')!, true);
  listSection(p, '스킬: 카탈로그에 id 없음', skillRes.get('unknownId')!, false);
  listSection(p, '스킬: 이름 다름', skillRes.get('nameMismatch')!, true);
  absentSection(p, '카탈로그상 한국 출시(확인일 이전)인데 인벤 목록에 없는 육성마', cardRes.absent);
  absentSection(p, '카탈로그상 한국 출시(확인일 이전)인데 인벤 목록에 없는 서포트', supRes.absent);
}

function writeJpLinks(
  p: Print,
  norm: NormalizedInven,
  jp: { events: number; linked: number },
): void {
  const L = norm.jp.linked;
  p('## 4. 일본어 원본 연결(jpRef)과 보정');
  p();
  p(
    `- 서포트 이벤트 ${jp.events}개 중 ${jp.linked}개(${pct(jp.linked, jp.events)})를 legacy 일본어 이벤트와 연결했다.`,
  );
  p(`  - 보상 토큰 유사도(선택지 수 같음, 0.5 이상, 최고 점수 유일): ${L.tokens}`);
  p(`  - 연속 이벤트 단계(①②③ ↔ 일본 id 끝 3자리): ${L.step}`);
  p(`  - 소거(남은 것 중 선택지 수가 같은 것이 한·일 각각 하나): ${L.elimination}`);
  p(
    `- 인벤에 빠진 스킬 힌트를 연결된 일본어 이벤트에서 채움(\`fix: "jp"\`): ${norm.jp.filledHints}건`,
  );
  p(
    `- 링크 없는 힌트 문구를 카탈로그 스킬 이름으로 id 찾음(\`fix: "name"\`): ${norm.jp.resolvedNames}건`,
  );
  p('- 육성마·공통 이벤트는 legacy 일본어 수집본이 없어 연결 대상이 없다(jpRef null).');
  p(
    '- 스킬 이름은 build가 카탈로그 이름으로 통일한다(id가 기준). 위 3장의 "이름 다름"은 인벤 원문 기준이다.',
  );
  p();
}

export function buildReport(
  raw: InvenRaw,
  norm: NormalizedInven,
  catalog: Catalog,
  checkedAt: string,
): { markdown: string; summary: string } {
  const out: string[] = [];
  const p: Print = (s = '') => void out.push(s);

  p('# 육성 이벤트 한국어 수집 리포트 (인벤)');
  p();
  p(
    `- 출처: 인벤 우마무스메 이벤트 선택지 검색기 (https://uma.inven.co.kr/dataninfo/deckbuilder/)`,
  );
  p(`- 확인일: ${checkedAt} (KST, 캐시 중 가장 늦게 받은 날)`);
  p(
    '- 생성: `pnpm --filter @uma/build-data collect -- training-events --source inven` (캐시가 있으면 `--offline`으로 재현)',
  );
  p();

  const missing = {
    umamusume: missingOwners(raw, 'umamusume'),
    supportCard: missingOwners(raw, 'supportCard'),
  };
  const st = parseStats(raw);
  const cardRes = checkOwners(norm.chara, catalog.cards, checkedAt);
  const supRes = checkOwners(norm.support, catalog.supports, checkedAt);
  const skillRes = checkSkills(norm, catalog.skills);
  const supEvents = norm.support.flatMap((o) => o.events);
  const jp = { events: supEvents.length, linked: supEvents.filter((e) => e.jpRef).length };

  writeCounts(p, raw, norm, missing);
  writeParsing(p, st);
  writeIdCheck(p, cardRes, supRes, skillRes);
  writeJpLinks(p, norm, jp);

  const summary =
    `inven 리포트: 육성마 ${raw.list.umamusume.length}(누락 ${missing.umamusume.length}) · 서포트 ${raw.list.supportCard.length}(누락 ${missing.supportCard.length}) · 공통 ${norm.common.events.length}개 / ` +
    `파싱 ${pct(st.parsed, st.lines)} (raw ${st.raw}) / 카드 id ${idRate(cardRes.res)}, ` +
    `서포트 id ${idRate(supRes.res)}, 스킬 id ${idRate(skillRes)} / jpRef ${pct(jp.linked, jp.events)}`;
  return { markdown: out.join('\n'), summary };
}
