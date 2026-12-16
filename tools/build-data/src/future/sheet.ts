/**
 * 사용자 시트 '말딸 미래시 계산기' xlsx → 미래시 원본 JSON(FUT-02·03).
 *
 *   pnpm --filter @uma/build-data collect -- future-sheet --src <시트.xlsx> [--out <폴더>]
 *
 * 산출(--out, 기본 tools/build-data/sources/future):
 *  - income.json   수입원 표·반복 규칙·단발 항목(랭크·구매 조건은 규칙으로 남긴다)
 *  - banners.json  픽업 일정(가챠 정보 시트)
 *  - tools/build-data/test/fixtures/future-sheet.json  시트와 같은 입력·기대값(대조 테스트용, 개인 메모 제외)
 *
 * 시트 수식 규칙(분석): 픽업 블록의 보유 = 직전 잔액 + (직전 시점, 이번 시작일] 수입 − 이번 사용.
 * 수입원 시트마다 계산기에 더하는 열이 다르다(COLUMNS 표). 같은 규칙으로 옮긴다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  FuturePackage,
  FutureBanner,
  FutureBannersFile,
  FutureIncomeFile,
  IncomeCategory,
  IncomeItem,
  IncomeRule,
  Resources,
  RewardTable,
  RewardTableId,
} from '@uma/schema/data';
import {
  FutureBannersFile as BannersSchema,
  FutureIncomeFile as IncomeSchema,
} from '@uma/schema/data';
import { SOURCES, TOOL_ROOT } from '../paths';
import { stringify } from '../util';
import { lastRow, readXlsx, serialToDate, type Sheet } from './xlsx';

type Col = 'D' | 'E' | 'F' | 'G';
const ALL: Col[] = ['D', 'E', 'F', 'G'];

/** 날짜형 수입원 시트(A 일섭, B 한섭, C 이름, D~G 재화) → 카테고리, 계산기에 더하는 열 */
export const DATED_SHEETS: { sheet: string; category: IncomeCategory; cols: Col[] }[] = [
  { sheet: '시나리오, 로그인 사료', category: 'scenario-login', cols: ALL },
  { sheet: 'g1 미션 사료', category: 'g1-mission', cols: ['D'] },
  { sheet: '신캐 사료', category: 'new-chara', cols: ['D'] },
  { sheet: '파카라이브 사료', category: 'paka-live', cols: ['D', 'G'] },
  { sheet: '챔미 사료', category: 'champions-meeting', cols: ALL },
  { sheet: '말오스 사료', category: 'league-of-heroes', cols: ALL },
  { sheet: '먼슬리 매치 사료', category: 'monthly-match', cols: ALL },
  { sheet: '이벤트 사료', category: 'event', cols: ALL },
  { sheet: '레이싱 카니발 사료', category: 'racing-carnival', cols: ALL },
  { sheet: '레전드 레이스 사료', category: 'legend-race', cols: ['D', 'G'] },
  { sheet: '노려라! 최강팀 사료', category: 'strongest-team', cols: ALL },
  { sheet: '타키온 인자연구 사료', category: 'takion-research', cols: ALL },
  { sheet: '트레이너 기능 시험 사료', category: 'trainer-exam', cols: ALL },
  { sheet: '기타 잡 사료', category: 'misc', cols: ALL },
  { sheet: '마스터즈 챌린지 사료', category: 'masters-challenge', cols: ALL },
];

const RES_OF: Record<Col, keyof Resources> = {
  D: 'jewels',
  E: 'charTickets',
  F: 'supportTickets',
  G: 'shards',
};

const shortHash = (s: string): string =>
  crypto.createHash('sha1').update(s).digest('hex').slice(0, 6);
const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0;
const res = (r: Partial<Resources> = {}): Resources => ({
  jewels: r.jewels ?? 0,
  charTickets: r.charTickets ?? 0,
  supportTickets: r.supportTickets ?? 0,
  shards: r.shards ?? 0,
});

function get(sheet: Sheet, ref: string) {
  return sheet.get(ref);
}
const dateAt = (sheet: Sheet, ref: string): string | null => {
  const v = get(sheet, ref)?.v;
  return typeof v === 'number' && v > 20000 ? serialToDate(v) : null;
};
const str = (sheet: Sheet, ref: string): string | null => {
  const v = get(sheet, ref)?.v;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};

/** 한국 날짜: 확인일 이전이면 확정(krDate), 이후면 예상(krEstimated) */
function krDates(kr: string | null, jp: string | null, checkedAt: string) {
  if (!kr) return { krDate: null, krEstimated: null, jpDate: jp };
  return kr <= checkedAt
    ? { krDate: kr, krEstimated: null, jpDate: jp }
    : { krDate: null, krEstimated: kr, jpDate: jp };
}

const TABLE_BY_RANGE: [RegExp, RewardTableId][] = [
  [/\$A\$2:\$D\$13/, 'cm-legacy'],
  [/\$A\$16:\$D\$27/, 'cm'],
  [/\$F\$2:\$J\$5/, 'loh-legacy'],
  [/\$F\$8:\$J\$11/, 'loh'],
];

function readTables(book: Map<string, Sheet>): RewardTable[] {
  const pvp = book.get('PVP 보상')!;
  const rows = (rankCol: string, from: number, to: number, cols: [string, keyof Resources][]) => {
    const out: RewardTable['rows'] = [];
    for (let r = from; r <= to; r++) {
      const rank = str(pvp, `${rankCol}${r}`);
      if (!rank) continue;
      const reward = res(
        Object.fromEntries(cols.map(([c, k]) => [k, num(get(pvp, `${c}${r}`)?.v)])),
      );
      out.push({ rank, reward });
    }
    return out;
  };
  const cmCols: [string, keyof Resources][] = [
    ['B', 'jewels'],
    ['C', 'charTickets'],
    ['D', 'supportTickets'],
  ];
  const lohCols: [string, keyof Resources][] = [
    ['G', 'jewels'],
    ['H', 'charTickets'],
    ['I', 'supportTickets'],
    ['J', 'shards'],
  ];
  const pass = book.get('트레이닝 패스')!;
  const passRow = (r: number) =>
    res({
      jewels: num(get(pass, `C${r}`)?.v),
      charTickets: num(get(pass, `D${r}`)?.v),
      supportTickets: num(get(pass, `E${r}`)?.v),
      shards: num(get(pass, `F${r}`)?.v),
    });
  return [
    {
      id: 'cm-legacy',
      rankKey: 'cm',
      group: 'pvp',
      label: '챔피언스 미팅(24년 4월 이전)',
      rows: rows('A', 2, 13, cmCols),
    },
    {
      id: 'cm',
      rankKey: 'cm',
      group: 'pvp',
      label: '챔피언스 미팅',
      rows: rows('A', 16, 27, cmCols),
    },
    {
      id: 'loh-legacy',
      rankKey: 'loh',
      group: 'pvp',
      label: '리그 오브 히어로스(24년 5월 이전)',
      rows: rows('F', 2, 5, lohCols),
    },
    {
      id: 'loh',
      rankKey: 'loh',
      group: 'pvp',
      label: '리그 오브 히어로스',
      rows: rows('F', 8, 11, lohCols),
    },
    {
      id: 'team-race',
      rankKey: 'teamRace',
      group: 'pvp',
      label: '팀 레이스(주간)',
      rows: rows('F', 15, 16, [['G', 'jewels']]),
    },
    {
      id: 'circle',
      rankKey: 'circle',
      group: 'routine',
      label: '서클(월간)',
      rows: rows('F', 18, 28, [['G', 'jewels']]),
    },
    {
      id: 'training-pass',
      rankKey: 'pass',
      group: 'routine',
      label: '트레이닝 패스',
      rows: [
        { rank: 'premium', reward: passRow(2) },
        { rank: 'normal', reward: passRow(3) },
      ],
    },
  ];
}

/** 날짜 목록이 일정 간격(주·월)인지 확인하고 시작·끝을 돌려준다 */
function series(dates: string[], every: 'week' | 'month', label: string) {
  if (dates.length < 2) throw new Error(`${label}: 날짜가 부족합니다`);
  for (let i = 1; i < dates.length; i++) {
    const a = new Date(dates[i - 1]!);
    const b = new Date(dates[i]!);
    const ok =
      every === 'week'
        ? (b.getTime() - a.getTime()) / 86_400_000 === 7
        : b.getUTCDate() === a.getUTCDate() &&
          b.getUTCFullYear() * 12 +
            b.getUTCMonth() -
            (a.getUTCFullYear() * 12 + a.getUTCMonth()) ===
            1;
    if (!ok) throw new Error(`${label}: ${dates[i - 1]} → ${dates[i]} 간격이 ${every}가 아닙니다`);
  }
  return { start: dates[0]!, end: dates[dates.length - 1]!, day: Number(dates[0]!.slice(8, 10)) };
}

function columnDates(sheet: Sheet, col: string, from: number): string[] {
  const out: string[] = [];
  for (let r = from; r <= lastRow(sheet); r++) {
    const d = dateAt(sheet, `${col}${r}`);
    if (d) out.push(d);
  }
  return out;
}

/** 데일리 쥬얼팩 '첫쥬얼' 행 간격(일). 일정하지 않으면 오류 */
function packCycle(pack: Sheet): number {
  const firsts: number[] = [];
  for (let r = 2; r <= lastRow(pack); r++) if (str(pack, `B${r}`)?.includes('첫')) firsts.push(r);
  const gaps = new Set(firsts.slice(1).map((r, i) => r - firsts[i]!));
  if (gaps.size !== 1)
    throw new Error(`데일리 쥬얼팩 주기가 일정하지 않습니다: ${[...gaps].join(',')}`);
  return [...gaps][0]!;
}

/**
 * 과금 상품(FUT-01 구매 계획): 시트 상품 시트 → 패키지 효과.
 * 시트는 구매 여부를 전역으로 켜고 껐지만, 앱은 패키지와 구매 기간으로 나눈다.
 */
function readPackages(book: Map<string, Sheet>, checkedAt: string): FuturePackage[] {
  const pack = book.get('데일리 쥬얼팩')!;
  const pass = book.get('트레이닝 패스')!;
  const src = (sheet: string, note?: string) => [
    { name: `사용자 시트 「말딸 미래시 계산기」 — ${sheet}`, checkedAt, ...(note ? { note } : {}) },
  ];
  return [
    {
      id: 'daily-jewel-pack',
      name: '데일리 쥬얼팩',
      effect: {
        kind: 'dailyJewels',
        days: packCycle(pack),
        first: res({ jewels: num(get(pack, 'F2')?.v) }),
        daily: res({ jewels: num(get(pack, 'F3')?.v) }),
      },
      sources: src(
        '데일리 쥬얼팩',
        '산 날 첫 보상(F2), 이후 일일 보상(F3). 첫쥬얼 행 간격이 지급 일수',
      ),
    },
    {
      id: 'training-pass-premium',
      name: str(pass, 'B2') ?? '트레이닝 패스 - 프리미엄',
      effect: { kind: 'tableRank', table: 'training-pass', rank: 'premium', fallback: 'normal' },
      sources: src('트레이닝 패스', `프리미엄(B2) 보상, 안 사면 ${str(pass, 'B3') ?? '일반'}(B3)`),
    },
    {
      id: 'select-ticket',
      name: '선택권',
      effect: { kind: 'offers', condition: 'selectTicket' },
      sources: src('패키지(선택권,흑우팩)', 'A~D열: 주년 선택권 보너스 쥬얼'),
    },
    {
      id: 'heukwoo-pack',
      name: '흑우팩',
      effect: { kind: 'offers', condition: 'heukwoo' },
      sources: src('패키지(선택권,흑우팩)', 'F~I열: 흑우팩 쥬얼'),
    },
    {
      id: 'medal-shop',
      name: '메달 상점',
      effect: { kind: 'monthlyShopShard', shards: 1 },
      sources: src('월초 상점', 'E열: 메달 상점 구매 시 무지개 조각 1'),
    },
  ];
}

function readRules(book: Map<string, Sheet>): IncomeRule[] {
  const daily = book.get('일일 미션')!;
  const ct = book.get('서클 팀레 보상')!;
  const shop = book.get('월초 상점')!;
  const team = series(columnDates(ct, 'A', 2), 'week', '팀레 보상');
  const circle = series(columnDates(ct, 'E', 2), 'month', '서클 보상');
  const monthly = series(columnDates(shop, 'A', 2), 'month', '월초 상점');
  return [
    {
      id: 'daily-mission',
      category: 'daily-mission',
      name: '일일 미션',
      every: 'day',
      start: null,
      end: null,
      reward: { kind: 'fixed', value: res({ jewels: num(get(daily, 'C2')?.v) }) },
    },
    {
      id: 'team-race',
      category: 'team-race',
      name: '팀 레이스 보상',
      every: 'week',
      start: team.start,
      end: team.end,
      reward: { kind: 'table', table: 'team-race' },
    },
    {
      id: 'circle',
      category: 'circle',
      name: '서클 보상',
      every: 'month',
      start: circle.start,
      end: circle.end,
      dayOfMonth: circle.day,
      reward: { kind: 'table', table: 'circle' },
    },
    {
      id: 'monthly-shop',
      category: 'monthly-shop',
      name: '월초 상점',
      every: 'month',
      start: monthly.start,
      end: monthly.end,
      dayOfMonth: monthly.day,
      reward: { kind: 'monthlyShop' },
      note: '말·서포트 티켓 교환 수는 입력값, 무지개 조각은 메달 상점 구매 시 1',
    },
  ];
}

function readItems(book: Map<string, Sheet>, checkedAt: string): IncomeItem[] {
  const items: IncomeItem[] = [];
  const ids = new Set<string>();
  const push = (item: IncomeItem) => {
    let id = item.id;
    for (let i = 2; ids.has(id); i++) id = `${item.id}-${i}`;
    ids.add(id);
    items.push({ ...item, id });
  };
  for (const { sheet: name, category, cols } of DATED_SHEETS) {
    const sheet = book.get(name);
    if (!sheet) throw new Error(`시트 없음: ${name}`);
    for (let r = 2; r <= lastRow(sheet); r++) {
      const title = str(sheet, `C${r}`);
      const jp = dateAt(sheet, `A${r}`);
      const kr = dateAt(sheet, `B${r}`);
      if (!title || (!jp && !kr)) continue;
      const formula = get(sheet, `D${r}`)?.f ?? '';
      const table = TABLE_BY_RANGE.find(([re]) => re.test(formula))?.[1];
      const value = res(
        Object.fromEntries(cols.map((c) => [RES_OF[c], num(get(sheet, `${c}${r}`)?.v)])),
      );
      const url = str(sheet, `H${r}`);
      push({
        id: `${category}-${jp ?? kr}-${shortHash(title)}`,
        category,
        name: koName(title),
        dates: krDates(kr, jp, checkedAt),
        reward: table ? { kind: 'table', table } : { kind: 'fixed', value },
        ...(url?.startsWith('http') ? { sources: [{ name: '시트 출처', url }] } : {}),
      });
    }
  }
  // 패키지: A~D 선택권, F~I 흑우팩
  const pkg = book.get('패키지(선택권,흑우팩)')!;
  for (let r = 2; r <= lastRow(pkg); r++) {
    for (const [jc, kc, nc, vc, category, condition] of [
      ['A', 'B', 'C', 'D', 'package-select', 'selectTicket'],
      ['F', 'G', 'H', 'I', 'package-heukwoo', 'heukwoo'],
    ] as const) {
      const title = str(pkg, `${nc}${r}`);
      const jp = dateAt(pkg, `${jc}${r}`);
      const kr = dateAt(pkg, `${kc}${r}`);
      if (!title || (!jp && !kr)) continue;
      push({
        id: `${category}-${jp ?? kr}-${shortHash(title)}`,
        category,
        name: koName(title),
        dates: krDates(kr, jp, checkedAt),
        reward: { kind: 'fixed', value: res({ jewels: num(get(pkg, `${vc}${r}`)?.v) }) },
        condition,
      });
    }
  }
  // 트레이닝 패스: 지급일이 불규칙해서 날짜별 항목
  const pass = book.get('트레이닝 패스')!;
  for (let r = 5; r <= lastRow(pass); r++) {
    const kr = dateAt(pass, `A${r}`);
    const title = str(pass, `B${r}`);
    if (!kr || !title) continue;
    push({
      id: `training-pass-${kr}`,
      category: 'training-pass',
      name: title,
      dates: krDates(kr, null, checkedAt),
      reward: { kind: 'table', table: 'training-pass' },
    });
  }
  return items;
}

/** 픽업 이름 "(26.12.13)말A,말B+서포트A,서포트B" → 대상 이름과 구성 */
export function parseBannerName(name: string): {
  title: string;
  charas: string[];
  supports: string[];
  select: boolean;
} {
  const title = name.replace(/^\(\d{2}\.\d{2}\.\d{2}\)\s*/, '');
  const [left = '', ...rest] = title.split('+');
  const right = rest.join('+');
  const split = (s: string) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  const select = /셀렉트/.test(right);
  return {
    title,
    charas: split(left),
    supports: select ? [] : split(right),
    select,
  };
}

/**
 * 시트 문구의 한국 서버 표기 보정(UI 점검 #27). 보여 주는 이름에만 쓰고 id 해시에는 원문을 쓴다(id 안정).
 * 픽업 이름은 약칭 매핑(banner-map)이 원문을 읽으므로 건드리지 않는다(화면은 도감 이름을 쓴다).
 */
const KO_NAME_FIX: readonly [RegExp, string][] = [[/듀랜달/g, '뒤랑달']];
export const koName = (s: string): string =>
  KO_NAME_FIX.reduce((acc, [re, to]) => acc.replace(re, to), s);

/**
 * 픽업 id(날짜 없음, T14 결정 26·27): `b-<이름 해시>`. 이름이 같은 픽업(복각)만 시작일 순서로 `-2`, `-3`.
 * 파일 순서가 아니라 시작일 순서라 데이터 순서가 바뀌어도 id가 같다. 입력 순서대로 id를 돌려준다.
 */
export function bannerIds(rows: readonly { name: string; start: string }[]): string[] {
  const base = rows.map((r) => `b-${shortHash(r.name)}`);
  const byBase = new Map<string, number[]>();
  base.forEach((b, i) => byBase.set(b, [...(byBase.get(b) ?? []), i]));
  const out = [...base];
  for (const [b, idx] of byBase) {
    if (idx.length < 2) continue;
    idx
      .sort((x, y) =>
        rows[x]!.start < rows[y]!.start ? -1 : rows[x]!.start > rows[y]!.start ? 1 : x - y,
      )
      .forEach((i, n) => (out[i] = n === 0 ? b : `${b}-${n + 1}`));
  }
  return out;
}

function readBanners(book: Map<string, Sheet>, checkedAt: string): FutureBanner[] {
  const g = book.get('가챠 정보(평가x)')!;
  const out: FutureBanner[] = [];
  const raw: string[] = [];
  for (let r = 2; r <= lastRow(g); r++) {
    const name = str(g, `A${r}`);
    const start = dateAt(g, `C${r}`);
    if (!name || !start || name === '없음') continue;
    const end = dateAt(g, `D${r}`);
    const p = parseBannerName(name);
    const kind =
      p.charas.length && p.supports.length ? 'both' : p.supports.length ? 'support' : 'chara';
    out.push({
      id: '',
      name: p.title,
      kind,
      dates: krDates(start, null, checkedAt),
      endKr: end,
      freePulls: num(get(g, `E${r}`)?.v),
      select: p.select,
      targets: { cards: [], supports: [] },
      targetNames: [...p.charas, ...p.supports],
      note: null,
      sources: [{ name: '말딸 미래시 계산기 — 가챠 정보', checkedAt }],
    });
    raw.push(name);
  }
  // id는 날짜 없이 이름으로(예상일이 움직여도 저장된 계획·숨김이 따라가게)
  const ids = bannerIds(
    out.map((b, i) => ({ name: raw[i]!, start: b.dates.krDate ?? b.dates.krEstimated ?? '' })),
  );
  return out.map((b, i) => ({ ...b, id: ids[i]! }));
}

/** 계산기 탭의 입력·기대값(대조 테스트용). 메모(K·L열)는 넣지 않는다. */
function readCalculator(book: Map<string, Sheet>, banners: FutureBanner[]) {
  const c = book.get('계산기(평가x)')!;
  const POOL: Record<string, 'chara' | 'support' | 'both'> = {
    말딸: 'chara',
    서폿: 'support',
    '말딸+서폿': 'both',
  };
  const blocks = [];
  for (let r = 10; ; r += 8) {
    const name = str(c, `A${r}`);
    if (!name || name === '없음') break;
    const start = dateAt(c, `G${r + 1}`)!;
    const banner = banners.find((b) => b.dates.krDate === start || b.dates.krEstimated === start);
    const title = parseBannerName(name).title;
    if (!banner || banner.name !== title)
      throw new Error(`계산기 픽업을 가챠 정보에서 찾지 못함: ${name}`);
    blocks.push({
      bannerId: banner.id,
      start,
      plan: {
        pool: POOL[str(c, `G${r}`) ?? '말딸'] ?? 'chara',
        pull: get(c, `J${r}`)?.v === true,
        useCharTickets: num(get(c, `J${r + 4}`)?.v),
        useSupportTickets: num(get(c, `J${r + 5}`)?.v),
        extraJewels: num(get(c, `J${r + 6}`)?.v),
        useStones: num(get(c, `H${r + 6}`)?.v),
      },
      expected: {
        plannedJewels: num(get(c, `J${r + 3}`)?.v),
        after: res({
          jewels: num(get(c, `G${r + 3}`)?.v),
          charTickets: num(get(c, `G${r + 4}`)?.v),
          supportTickets: num(get(c, `G${r + 5}`)?.v),
          shards: num(get(c, `G${r + 6}`)?.v),
        }),
      },
    });
  }
  const yes = (ref: string) => str(c, ref) === '구매';
  return {
    base: dateAt(c, 'B2')!,
    holdings: res({
      jewels: num(get(c, 'B3')?.v),
      charTickets: num(get(c, 'B4')?.v),
      supportTickets: num(get(c, 'B5')?.v),
      shards: num(get(c, 'B6')?.v),
    }),
    income: {
      ranks: {
        circle: str(c, 'D2')!,
        teamRace: str(c, 'D3')!,
        cm: str(c, 'D4')!,
        loh: str(c, 'D5')!,
      },
      pass: yes('F3') ? 'premium' : 'normal',
      purchases: {
        dailyPack: yes('F2'),
        dailyPackDate: dateAt(c, 'G2'),
        selectTicket: yes('F4'),
        heukwoo: yes('F5'),
        medalShop: yes('F6'),
      },
      monthlyShop: { charTickets: num(get(c, 'D6')?.v), supportTickets: num(get(c, 'D7')?.v) },
    },
    expectedJewels: { chara: num(get(c, 'J6')?.v), support: num(get(c, 'K6')?.v) },
    blocks,
  };
}

/** 기간 사료 계산기 탭: 입력 기간과 행별 값 */
function readPeriodCalculator(book: Map<string, Sheet>) {
  const p = book.get('기간 사료 계산기')!;
  const rows: { label: string; total: Resources }[] = [];
  for (let r = 4; r <= 26; r++) {
    const label = str(p, `A${r}`);
    if (!label) continue;
    rows.push({
      label,
      total: res({
        jewels: num(get(p, `B${r}`)?.v),
        charTickets: num(get(p, `C${r}`)?.v),
        supportTickets: num(get(p, `D${r}`)?.v),
        shards: num(get(p, `E${r}`)?.v),
      }),
    });
  }
  const total = res({
    jewels: num(get(p, 'B27')?.v),
    charTickets: num(get(p, 'C27')?.v),
    supportTickets: num(get(p, 'D27')?.v),
    shards: num(get(p, 'E27')?.v),
  });
  // 시트는 A104(= 시작일 − 1) 초과 ~ 끝일 이하로 더한다 → 시작일 포함
  return { start: dateAt(p, 'A2')!, end: dateAt(p, 'B2')!, rows, total };
}

/**
 * 시트 원본 행을 SUMIFS 방식 그대로 더한 값(대조 기준). 반복 규칙으로 바꾼 수입이 원래 행과 같은지 확인용.
 * from 초과 ~ to 이하.
 */
function rawSums(book: Map<string, Sheet>, from: string, to: string): Resources {
  const total = res();
  const add = (k: keyof Resources, v: unknown) => (total[k] += num(v));
  const inRange = (d: string | null) => d !== null && d > from && d <= to;
  const c = book.get('계산기(평가x)')!;
  const daily = book.get('일일 미션')!;
  for (let r = 2; r <= lastRow(daily); r++)
    if (inRange(dateAt(daily, `A${r}`))) add('jewels', get(daily, `C${r}`)?.v);
  if (str(c, 'F2') === '구매') {
    const pack = book.get('데일리 쥬얼팩')!;
    for (let r = 2; r <= lastRow(pack); r++)
      if (inRange(dateAt(pack, `A${r}`))) add('jewels', get(pack, `C${r}`)?.v);
  }
  const ct = book.get('서클 팀레 보상')!;
  for (let r = 2; r <= lastRow(ct); r++) {
    if (inRange(dateAt(ct, `A${r}`))) add('jewels', get(ct, `C${r}`)?.v);
    if (inRange(dateAt(ct, `E${r}`))) add('jewels', get(ct, `G${r}`)?.v);
  }
  for (const { sheet, cols } of DATED_SHEETS) {
    const s = book.get(sheet)!;
    for (let r = 2; r <= lastRow(s); r++) {
      if (!inRange(dateAt(s, `B${r}`))) continue;
      for (const col of cols) add(RES_OF[col], get(s, `${col}${r}`)?.v);
    }
  }
  const pass = book.get('트레이닝 패스')!;
  for (let r = 5; r <= lastRow(pass); r++) {
    if (!inRange(dateAt(pass, `A${r}`))) continue;
    add('jewels', get(pass, `C${r}`)?.v);
    add('charTickets', get(pass, `D${r}`)?.v);
    add('supportTickets', get(pass, `E${r}`)?.v);
    add('shards', get(pass, `F${r}`)?.v);
  }
  const shop = book.get('월초 상점')!;
  for (let r = 2; r <= lastRow(shop); r++) {
    if (!inRange(dateAt(shop, `A${r}`))) continue;
    add('charTickets', get(shop, `C${r}`)?.v);
    add('supportTickets', get(shop, `D${r}`)?.v);
    add('shards', get(shop, `E${r}`)?.v);
  }
  const pkg = book.get('패키지(선택권,흑우팩)')!;
  for (let r = 2; r <= lastRow(pkg); r++) {
    if (str(c, 'F4') === '구매' && inRange(dateAt(pkg, `B${r}`)))
      add('jewels', get(pkg, `D${r}`)?.v);
    if (str(c, 'F5') === '구매' && inRange(dateAt(pkg, `G${r}`)))
      add('jewels', get(pkg, `I${r}`)?.v);
  }
  return total;
}

export function convertSheet(file: string, opts: { out?: string; checkedAt?: string } = {}) {
  const book = readXlsx(file);
  const calcSheet = book.get('계산기(평가x)');
  if (!calcSheet)
    throw new Error('계산기(평가x) 시트가 없습니다. 미래시 계산기 xlsx인지 확인하세요');
  const checkedAt = opts.checkedAt ?? dateAt(calcSheet, 'B2')!;
  const meta = {
    sources: [
      {
        name: '사용자 시트 「말딸 미래시 계산기 v6.1.1 (2026.11.10)」',
        checkedAt,
        note: '수입원 시트 20여 개 + PVP 보상 + 가챠 정보. 한섭 날짜는 시트의 일섭 날짜 + 카테고리별 격차(대부분 476일, 리그 오브 히어로스 474일, GⅠ 미션 365일)',
      },
    ],
    notes: [`한국 날짜가 확인일(${checkedAt}) 이후인 항목은 krEstimated(예상)로 둔다.`],
  };
  const income: FutureIncomeFile = IncomeSchema.parse({
    schemaVersion: 1,
    meta,
    tables: readTables(book),
    packages: readPackages(book, checkedAt),
    rules: readRules(book),
    items: readItems(book, checkedAt),
  });
  const banners: FutureBannersFile = BannersSchema.parse({
    schemaVersion: 1,
    meta,
    items: readBanners(book, checkedAt),
  });
  const calc = readCalculator(book, banners.items);
  const period = readPeriodCalculator(book);
  // 대조 기간: 시트 기간 계산기 + 기준일 이후 몇 구간(원본 행 합계)
  const ranges = [
    { from: calc.base, to: '2027-01-10' },
    { from: '2027-01-10', to: '2027-04-30' },
    { from: calc.base, to: '2027-12-31' },
    { from: '2025-12-31', to: '2026-06-30' },
  ].map((r) => ({ ...r, total: rawSums(book, r.from, r.to) }));
  const fixture = {
    _comment:
      '사용자 시트 계산기 탭의 입력·결과(개인 메모 제외). tools/build-data/src/future/sheet.ts가 만든다. 대조 테스트: test/future-parity.test.ts',
    source: meta.sources[0],
    calculator: calc,
    period,
    rawRanges: ranges,
  };
  const outDir = opts.out ?? path.join(SOURCES, 'future');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'income.json'), stringify(income, true));
  fs.writeFileSync(path.join(outDir, 'banners.json'), stringify(banners, true));
  const fixtureDir = path.join(TOOL_ROOT, 'test/fixtures');
  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.writeFileSync(path.join(fixtureDir, 'future-sheet.json'), stringify(fixture, true));
  console.log(
    `future-sheet: 수입 항목 ${income.items.length}, 규칙 ${income.rules.length}, 표 ${income.tables.length}, 픽업 ${banners.items.length}, 계산기 블록 ${calc.blocks.length}`,
  );
}
