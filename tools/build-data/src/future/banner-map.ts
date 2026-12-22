/**
 * 시트 픽업 약칭 → 도감 카드·서포트 id 자동 추정(FUT-03). 순수 함수.
 *
 * 1. 후보: 픽업 시작일(한국) ±2일에 한국 출시(확정·예상)되는 ★2·★3 육성 카드 / SSR 서포트
 * 2. 서포트 약칭의 능력 접두어(스피드·쓰 / 스태 / 파워·파 / 근성·근 / 지능·능 / 친구)로 종류를 좁힌다
 * 3. 남은 글자를 자모 단위 최장 공통 부분열로 이름과 비교(올페 ↔ 오르페브르, 트레센드 ↔ 트랜센드)
 * 4. 점수 높은 짝부터 배정하고, 남은 약칭과 후보가 하나씩이면(같은 종류) 그대로 배정
 * 5. 보정 표(sources/future/banner-targets.json)가 있으면 그것이 우선
 */
import type { SupportType } from '@uma/schema/data';

export interface MapCandidate {
  id: string;
  kind: 'card' | 'support';
  /** 한국어 이름(없으면 일본어) */
  name: string;
  /** 서포트 종류 */
  type?: SupportType;
  /** 한국 출시일(확정 또는 예상) */
  krDate: string | null;
}

export interface TargetOverride {
  /** 픽업 시작일(한국) */
  start: string;
  nickname: string;
  /** 도감 id. null이면 대상 아님(복각·도감에 없는 카드 등)으로 처리 */
  id: string | null;
  kind?: 'card' | 'support';
  reason: string;
}

export type MapReason = 'name' | 'only' | 'manual';

export interface MappedTarget {
  nickname: string;
  id: string;
  kind: 'card' | 'support';
  name: string;
  reason: MapReason;
  score: number;
}

export interface BannerMapResult {
  mapped: MappedTarget[];
  /** 대상 아님으로 보정한 약칭 */
  excluded: string[];
  /** 못 찾은 약칭 */
  unmapped: string[];
}

const STAT_PREFIX: [RegExp, SupportType][] = [
  [/^(스피드|쓰)\s*/, 'speed'],
  [/^(스태미나|스태)\s*/, 'stamina'],
  [/^(파워|파)\s*/, 'power'],
  [/^(근성|근)\s*/, 'guts'],
  [/^(지능|능|지)\s*/, 'wit'],
  [/^친구\s*/, 'friend'],
];

const FULL_STAT_WORD = /^(스피드|스태미나|스태|파워|근성|지능|친구)/;

/** 서포트 약칭 → 종류·나머지 글자. "키요코(친구카드)"처럼 괄호에 친구가 있으면 friend */
export function parseSupportNick(nick: string): { type: SupportType | null; core: string } {
  const paren = /\(([^)]*)\)/.exec(nick)?.[1] ?? '';
  const bare = nick.replace(/\([^)]*\)/g, '').trim();
  if (/친구/.test(paren)) return { type: 'friend', core: bare };
  for (const [re, type] of STAT_PREFIX)
    if (re.test(bare)) return { type, core: bare.replace(re, '') };
  return { type: null, core: bare };
}

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];

/** 한글 음절을 자모로, 공백·기호는 버리고 영문은 소문자로 */
export function jamo(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    const c = ch.codePointAt(0)!;
    if (c >= 0xac00 && c <= 0xd7a3) {
      const i = c - 0xac00;
      out += CHO[Math.floor(i / 588)]! + JUNG[Math.floor((i % 588) / 28)]! + JONG[i % 28]!;
    } else if (/[\p{L}\p{N}]/u.test(ch)) out += ch.toLowerCase();
  }
  return out;
}

/** 최장 공통 부분열 길이 */
function lcs(a: string, b: string): number {
  const prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : Math.max(prev[j]!, prev[j - 1]!);
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** 약칭이 이름을 얼마나 덮는가(0~1): 공통 자모 ÷ 약칭 자모 */
export function nameScore(core: string, name: string): number {
  const a = jamo(core);
  if (!a) return 0;
  return lcs(a, jamo(name)) / a.length;
}

const day = (d: string) => Date.parse(d) / 86_400_000;

/** 픽업 시작일 ±window일에 출시되는 후보 */
function candidatesFor(start: string, all: readonly MapCandidate[], window = 2): MapCandidate[] {
  return all.filter((c) => c.krDate !== null && Math.abs(day(c.krDate) - day(start)) <= window);
}

const MIN_SCORE = 0.5;

/** 이름을 맞춰 볼 약칭 한 개 */
interface PendingNick {
  nick: string;
  kind: 'card' | 'support';
  type: SupportType | null;
  core: string;
}

/** '+' 없는 픽업 이름은 전부 왼쪽(카드)으로 들어오므로, 능력 단어로 시작하면 서포트로 본다(예: "근성 파인 모션") */
function parseNick(nick: string, side: 'card' | 'support'): PendingNick {
  if (side === 'support' || FULL_STAT_WORD.test(nick))
    return { nick, kind: 'support', ...parseSupportNick(nick) };
  return { nick, kind: 'card', type: null, core: nick.replace(/\([^)]*\)/g, '').trim() };
}

/** 보정 표에 있는 약칭을 먼저 정하고, 나머지는 이름으로 맞춰 볼 목록(pending)으로 넘긴다 */
function applyOverrides(
  start: string,
  sides: readonly (readonly [readonly string[], 'card' | 'support'])[],
  all: readonly MapCandidate[],
  overrides: readonly TargetOverride[],
): { mapped: MappedTarget[]; excluded: string[]; pending: PendingNick[] } {
  const mapped: MappedTarget[] = [];
  const excluded: string[] = [];
  const pending: PendingNick[] = [];
  const byId = new Map(all.map((c) => [c.id, c]));
  for (const [nicks, side] of sides) {
    for (const nick of nicks) {
      const o = overrides.find((x) => x.start === start && x.nickname === nick);
      if (!o) pending.push(parseNick(nick, side));
      else if (o.id === null) excluded.push(nick);
      else {
        const c = byId.get(o.id);
        mapped.push({
          nickname: nick,
          id: o.id,
          kind: o.kind ?? c?.kind ?? side,
          name: c?.name ?? o.id,
          reason: 'manual',
          score: 1,
        });
      }
    }
  }
  return { mapped, excluded, pending };
}

/**
 * 픽업 하나의 약칭들 → id.
 * @param charas 이름 '+' 왼쪽(육성 카드) 약칭
 * @param supports '+' 오른쪽(서포트) 약칭
 */
export function mapBannerTargets(
  start: string,
  charas: readonly string[],
  supports: readonly string[],
  all: readonly MapCandidate[],
  overrides: readonly TargetOverride[] = [],
): BannerMapResult {
  const { mapped, excluded, pending } = applyOverrides(
    start,
    [
      [charas, 'card'],
      [supports, 'support'],
    ],
    all,
    overrides,
  );
  const used = new Set(mapped.map((m) => m.id));
  const pool = candidatesFor(start, all).filter((c) => !used.has(c.id));
  // ① 이름 점수 높은 짝부터
  const pairs: { i: number; c: MapCandidate; score: number }[] = [];
  pending.forEach((p, i) => {
    for (const c of pool) {
      if (c.kind !== p.kind) continue;
      if (p.type && c.type !== p.type) continue;
      pairs.push({ i, c, score: nameScore(p.core, c.name) });
    }
  });
  pairs.sort((a, b) => b.score - a.score || a.c.id.localeCompare(b.c.id));
  const done = new Set<number>();
  for (const { i, c, score } of pairs) {
    if (score < MIN_SCORE || done.has(i) || used.has(c.id)) continue;
    const p = pending[i]!;
    mapped.push({ nickname: p.nick, id: c.id, kind: c.kind, name: c.name, reason: 'name', score });
    done.add(i);
    used.add(c.id);
  }
  // ② 남은 약칭과 후보가 같은 묶음(카드 / 서포트 종류)에 하나씩이면 배정
  const left = pending.map((p, i) => ({ p, i })).filter(({ i }) => !done.has(i));
  const group = (kind: 'card' | 'support', type: SupportType | null) => `${kind}:${type ?? '*'}`;
  const groups = new Map<string, number[]>();
  for (const { p, i } of left)
    groups.set(group(p.kind, p.type), [...(groups.get(group(p.kind, p.type)) ?? []), i]);
  for (const [key, idx] of groups) {
    if (idx.length !== 1) continue;
    const p = pending[idx[0]!]!;
    const [kind, type] = key.split(':') as ['card' | 'support', string];
    const rest = pool.filter(
      (c) => !used.has(c.id) && c.kind === kind && (type === '*' || c.type === type),
    );
    if (rest.length !== 1) continue;
    const c = rest[0]!;
    mapped.push({
      nickname: p.nick,
      id: c.id,
      kind: c.kind,
      name: c.name,
      reason: 'only',
      score: nameScore(p.core, c.name),
    });
    done.add(idx[0]!);
    used.add(c.id);
  }
  const unmapped = pending.filter((_, i) => !done.has(i)).map((p) => p.nick);
  const order = [...charas, ...supports];
  mapped.sort((a, b) => order.indexOf(a.nickname) - order.indexOf(b.nickname));
  return { mapped, excluded, unmapped };
}

export interface SheetBannerLike {
  id: string;
  name: string;
  dates: { krDate: string | null; krEstimated: string | null };
  targets: { cards: string[]; supports: string[] };
  targetNames: string[];
}

export interface MapReport {
  total: number;
  mapped: number;
  byReason: Record<MapReason, number>;
  excluded: { bannerId: string; nickname: string }[];
  unmapped: { bannerId: string; start: string; nickname: string }[];
}

/**
 * 시트 픽업들의 대상 id를 채운다(이미 targets가 있는 픽업은 그대로).
 * 이름은 "말A,말B+서포트A,서포트B"(셀렉트 가챠는 대상 아님). 오른쪽의 '+'도 구분자로 본다.
 */
export function mapSheetBanners<B extends SheetBannerLike>(
  banners: readonly B[],
  all: readonly MapCandidate[],
  overrides: readonly TargetOverride[],
  parse: (name: string) => { charas: string[]; supports: string[] },
): { banners: B[]; report: MapReport } {
  const report: MapReport = {
    total: 0,
    mapped: 0,
    byReason: { name: 0, only: 0, manual: 0 },
    excluded: [],
    unmapped: [],
  };
  const out = banners.map((b) => {
    if (b.targets.cards.length || b.targets.supports.length) return b;
    const start = b.dates.krDate ?? b.dates.krEstimated;
    if (!start) return b;
    const p = parse(b.name);
    const supports = p.supports
      .flatMap((s) => s.split('+'))
      .map((s) => s.trim())
      .filter(Boolean);
    const r = mapBannerTargets(start, p.charas, supports, all, overrides);
    report.total += p.charas.length + supports.length - r.excluded.length;
    report.mapped += r.mapped.length;
    for (const m of r.mapped) report.byReason[m.reason] += 1;
    report.excluded.push(...r.excluded.map((nickname) => ({ bannerId: b.id, nickname })));
    report.unmapped.push(...r.unmapped.map((nickname) => ({ bannerId: b.id, start, nickname })));
    return {
      ...b,
      targets: {
        cards: r.mapped.filter((m) => m.kind === 'card').map((m) => m.id),
        supports: r.mapped.filter((m) => m.kind === 'support').map((m) => m.id),
      },
      // 매핑되지 않은 약칭만 남긴다(화면은 이름 그대로 보여 줌)
      targetNames: r.unmapped,
    };
  });
  return { banners: out, report };
}
