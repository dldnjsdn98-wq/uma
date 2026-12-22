/**
 * 일본 공식 공지(umamusume.jp 뉴스) → 이벤트 미래시 항목(FUT-03b). 순수 함수(네트워크 없음).
 * 입력은 수집 도구(collect-news.ts)가 저장한 공지 원문(sources/future/news-notices.json).
 */
import type { FutureEvent, FutureEventKind } from '@uma/schema/data';
import { findRace, type ScheduledRace } from '../steps/race-schedule';

/** 저장하는 공지 한 건(공식 API 응답에서 필요한 필드만, 본문은 태그를 걷어 낸 텍스트) */
export interface NewsNotice {
  id: number;
  title: string;
  /** 게시 시각(JST, 'YYYY-MM-DD HH:mm:ss') */
  postAt: string;
  /** 공지에 적힌 기간(JST). 없으면 null */
  fromAt: string | null;
  toAt: string | null;
  label: number;
  text: string;
}

const noticeUrl = (id: number): string => `https://umamusume.jp/news/detail/?id=${id}`;

/** 제목 → 종류. 위에서부터 먼저 맞는 것 */
const KIND_RULES: [RegExp, FutureEventKind][] = [
  [/チャンピオンズミーティング/, 'champions-meeting'],
  [/リーグ[\s・]?オブ[\s・]?ヒーローズ/, 'league-of-heroes'],
  [/レジェンドレース/, 'legend-race'],
  [/マンスリーマッチ/, 'monthly-match'],
  [/チーム競技場|チームレース/, 'team-race-season'],
  [/ストーリーイベント/, 'story-event'],
  [/レーシングカーニバル/, 'racing-carnival'],
  [/目指せ！?最強チーム/, 'strongest-team'],
  [/因子研究/, 'takion-research'],
  [/トレーナー技能試験/, 'trainer-exam'],
  [/マスターズチャレンジ/, 'masters-challenge'],
  [/新登場|ピックアップ|ガチャ/, 'gacha'],
  [/新シナリオ|育成シナリオ/, 'scenario'],
  [/Anniversary|周年/, 'anniversary'],
  [/キャンペーン|ログインボーナス/, 'campaign'],
];

/** 이벤트로 보지 않는 공지(정비·업데이트·굿즈·미디어·대회가 끝난 뒤의 상품 신청 등) */
const SKIP =
  /メンテナンス|不具合|アップデートのお知らせ|お詫び|WebStore|グッズ|出走が決定|放送|配信|コラボカフェ|発売|予約|募集|ライブ|声優|アニメ|書籍|コミック|プレゼント企画|特別賞品/;
/** 예고 공지(같은 이벤트의 "개최!" 공지가 따로 있음) */
const PREVIEW = /開催決定|【予告】|予告/;

const KIND_KO: Record<FutureEventKind, string> = {
  'champions-meeting': '챔피언스 미팅',
  'league-of-heroes': '리그 오브 히어로스',
  'legend-race': '레전드 레이스',
  'monthly-match': '먼슬리 매치',
  'team-race-season': '팀 레이스',
  'story-event': '스토리 이벤트',
  'racing-carnival': '레이싱 카니발',
  'strongest-team': '노려라! 최강팀',
  'takion-research': '타키온 인자연구',
  'trainer-exam': '트레이너 기능 시험',
  'masters-challenge': '마스터즈 챌린지',
  scenario: '신규 시나리오',
  anniversary: '주년 캠페인',
  campaign: '캠페인',
  'new-chara': '신캐릭터',
  gacha: '가챠',
  other: '기타',
};

/** 반년치 대전 레이스 일정 공지(예: 「12月～5月対戦レースイベント」) */
const isRaceSchedule = (title: string): boolean =>
  /対戦レースイベント/.test(title) && !/開催！|決定/.test(title);

export function classifyNotice(n: Pick<NewsNotice, 'title' | 'label'>): FutureEventKind | null {
  if (n.label !== 1) return null;
  if (isRaceSchedule(n.title)) return 'other';
  if (SKIP.test(n.title) || PREVIEW.test(n.title)) return null;
  for (const [re, kind] of KIND_RULES) if (re.test(n.title)) return kind;
  return null;
}

const TRACKS = '札幌|函館|福島|新潟|東京|中山|中京|京都|阪神|小倉|大井|川崎|船橋|盛岡|ロンシャン';
const TRACK_KO: Record<string, string> = {
  札幌: '삿포로',
  函館: '하코다테',
  福島: '후쿠시마',
  新潟: '니가타',
  東京: '도쿄',
  中山: '나카야마',
  中京: '주쿄',
  京都: '교토',
  阪神: '한신',
  小倉: '고쿠라',
  大井: '오이',
  川崎: '가와사키',
  船橋: '후나바시',
  盛岡: '모리오카',
  ロンシャン: '롱샹',
};

/** 본문에서 코스(경기장·마장·거리) */
export function parseCourse(text: string): FutureEvent['course'] {
  const m = new RegExp(
    `(${TRACKS})(?:レース場)?\\s*[：:・ ]?\\s*(芝|ダート)\\s*([0-9０-９]{3,4})\\s*m`,
  ).exec(text);
  if (!m) return null;
  const dist = Number(m[3]!.replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10)));
  return {
    trackName: TRACK_KO[m[1]!] ?? m[1]!,
    distance: dist,
    ground: m[2] === '芝' ? 'turf' : 'dirt',
  };
}

/** 제목 속 「…」 이름(없으면 제목 전체) */
function quotedName(title: string): string {
  const m = /[「『]([^」』]+)[」』]/.exec(title);
  return (m?.[1] ?? title).trim();
}

const dateOf = (at: string | null): string | null => (at ? at.slice(0, 10) : null);

function durationDays(from: string | null, to: string | null): number | null {
  if (!from || !to) return null;
  const d = Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);
  return d >= 0 ? d : null;
}

/** 공지에 기간이 없으면 본문 첫 "M/D HH:MM ～ M/D" 를 게시 연도 기준으로 읽는다 */
export function periodFromText(
  text: string,
  postAt: string,
): { from: string | null; to: string | null } {
  const m = /(\d{1,2})\/(\d{1,2})\s*\d{1,2}:\d{2}\s*[～~〜-]\s*(\d{1,2})\/(\d{1,2})/.exec(text);
  if (!m) return { from: null, to: null };
  const year = Number(postAt.slice(0, 4));
  const pm = Number(postAt.slice(5, 7));
  const mk = (mo: number, d: number, base: number) => {
    // 게시월보다 많이 앞선 달이면 다음 해(12월 공지의 1월 일정)
    const y = mo < base - 6 ? year + 1 : year;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  const fm = Number(m[1]);
  const from = mk(fm, Number(m[2]), pm);
  let to = mk(Number(m[3]), Number(m[4]), pm);
  if (to < from) to = mk(Number(m[3]), Number(m[4]), pm + 12);
  return { from, to };
}

export interface CardName {
  id: string;
  kind: 'card' | 'support';
  /** 일본어 '[칭호]이름' */
  ja: string;
  ko: string;
}

/** 본문에서 [칭호]이름 형태를 찾아 도감 이름으로 */
export function mapCards(text: string, cards: readonly CardName[]): CardName[] {
  const found: CardName[] = [];
  const norm = (s: string) =>
    s
      .replace(/[［[]/g, '[')
      .replace(/[］\]]/g, ']')
      .replace(/\s+/g, '');
  const body = norm(text);
  // 칭호까지 맞아야 한다(이름만으로는 보너스 대상 목록 등에 잘못 걸림)
  const at = new Map<CardName, number>();
  for (const c of cards) {
    if (!c.ja.startsWith('[')) continue;
    const i = body.indexOf(norm(c.ja));
    if (i >= 0) at.set(c, i);
  }
  // 본문에 나온 순서(앞쪽이 픽업 대상)
  found.push(...[...at].sort((a, b) => a[1] - b[1]).map(([c]) => c));
  return found;
}

/** 대회(챔피언스 미팅·리그 오브 히어로스)인가. 수입원 카테고리에도 쓴다 */
export const isRace = (kind: string): boolean =>
  kind === 'champions-meeting' || kind === 'league-of-heroes';

/** 공지 항목의 표시 이름: 가챠는 대상 카드, 대회는 종류와 부문, 나머지는 종류와 제목 */
function eventName(kind: FutureEventKind, ja: string, cards: readonly CardName[]): string {
  const shown = [...new Set(cards.map((c) => c.ko))];
  if (kind === 'gacha' && shown.length)
    return `픽업: ${shown.slice(0, 4).join(', ')}${shown.length > 4 ? ` 외 ${shown.length - 4}` : ''}`;
  if (isRace(kind)) return `${KIND_KO[kind]} ${raceLabel(ja)}`.trim();
  return `${KIND_KO[kind]} 「${ja}」`;
}

/**
 * 공지 → 이벤트 항목(한국 날짜는 build 단계에서 격차 모델로 붙인다).
 * 같은 종류·같은 시작일 공지가 여러 건이면 먼저 나온 것(게시 시각 이른 것)만 남긴다.
 */
export function noticesToEvents(
  notices: readonly NewsNotice[],
  opts: {
    checkedAt: string;
    cards?: readonly CardName[];
    /** 대회 일정표. 가까운 날짜의 서로 다른 대회를 가른다 */
    races?: readonly ScheduledRace[];
  },
): FutureEvent[] {
  const out = new Map<string, FutureEvent>();
  const races = opts.races ?? [];
  const sorted = [...notices].sort((a, b) => a.postAt.localeCompare(b.postAt) || a.id - b.id);
  for (const n of sorted) {
    const kind = classifyNotice(n);
    if (!kind) continue;
    if (isRaceSchedule(n.title)) {
      for (const e of parseRaceSchedule(n, opts.checkedAt))
        if (!isDuplicate(out, e, races)) out.set(e.id, e);
      continue;
    }
    // 공지의 from/to는 공지 게시 기간이라 이벤트 기간은 본문에서 먼저 찾는다
    const body = periodFromText(n.text, n.postAt);
    const period = body.from ? body : { from: dateOf(n.fromAt), to: null };
    const jpDate = period.from ?? dateOf(n.postAt)!;
    const mapped = opts.cards ? mapCards(n.text, opts.cards) : [];
    const event: FutureEvent = {
      id: `jp-${n.id}`,
      kind,
      name: eventName(kind, quotedName(n.title), mapped),
      nameJa: n.title,
      dates: { krDate: null, krEstimated: null, jpDate },
      durationDays: durationDays(period.from, period.to),
      summary: summarize(n.text),
      course: isRace(kind) || kind === 'legend-race' ? parseCourse(n.text) : null,
      incomeIds: [],
      sources: [
        { name: '우마무스메 일본 공식 공지', url: noticeUrl(n.id), checkedAt: opts.checkedAt },
      ],
    };
    if (!isDuplicate(out, event, races)) out.set(event.id, event);
  }
  return [...out.values()].sort(
    (a, b) =>
      (a.dates.jpDate ?? '').localeCompare(b.dates.jpDate ?? '') || a.id.localeCompare(b.id),
  );
}

/**
 * 같은 이벤트가 14일 안에 이미 있으면 중복(엔트리 시작·본선 등 공지가 여러 건).
 * 대회(CM·LOH)는 이름 표기가 공지마다 달라 종류·날짜로만 본다. 둘 다 일정표에 있으면 회차로 가른다
 * (2026년 9월 18일 MILE과 9월 29일 CLASSIC처럼 14일 안에 이어지는 대회가 있다).
 * 남기는 쪽: 개별 공지 > 일정 공지, 일정 공지끼리는 나중에 게시된 것(더 정확).
 */
function isDuplicate(
  events: Map<string, FutureEvent>,
  e: FutureEvent,
  races: readonly ScheduledRace[],
): boolean {
  const day = (d: string | null) => (d ? Date.parse(d) / 86_400_000 : NaN);
  const raceOf = (x: FutureEvent) => findRace(x.kind, x.dates.jpDate, races);
  const race = raceOf(e);
  const isSchedule = (x: FutureEvent) => /-s\d+$/.test(x.id);
  for (const x of events.values()) {
    if (x.kind !== e.kind || (!isRace(e.kind) && x.name !== e.name)) continue;
    if (Math.abs(day(x.dates.jpDate) - day(e.dates.jpDate)) > 14) continue;
    const other = raceOf(x);
    if (race && other && race !== other) continue;
    if (isSchedule(x)) {
      events.delete(x.id);
      return false;
    }
    return true;
  }
  return false;
}

/** "チャンピオンズミーティング MILE" → "MILE" */
const raceLabel = (ja: string): string =>
  ja
    .replace(/チャンピオンズミーティング|リーグ\s*オブ\s*ヒーローズ|レースイベント/g, '')
    .replace(/[「」『』]/g, '')
    .trim();

const DISTANCE_KO: Record<string, string> = {
  短距離: '단거리',
  マイル: '마일',
  中距離: '중거리',
  長距離: '장거리',
};

/**
 * 반년 일정 공지 → 대회 항목들.
 *   "12/21：チャンピオンズミーティングLONG" / "1月下旬：…" 다음 줄에 코스("中山 芝 2500m（長距離） …" 또는 "芝 マイル").
 * 상순·중순·하순은 5·15·25일로 두고 요약에 "대략"을 붙인다.
 */
export function parseRaceSchedule(n: NewsNotice, checkedAt: string): FutureEvent[] {
  const lines = n.text.split('\n');
  const out: FutureEvent[] = [];
  const year = Number(n.postAt.slice(0, 4));
  const postMonth = Number(n.postAt.slice(5, 7));
  for (let i = 0; i < lines.length; i++) {
    const m =
      /^(\d{1,2})(?:\/(\d{1,2})|月(上旬|中旬|下旬))[：:]\s*(チャンピオンズミーティング|リーグ\s*オブ\s*ヒーローズ)\s*(.*)$/.exec(
        lines[i]!,
      );
    if (!m) continue;
    const month = Number(m[1]);
    const day = m[2] ? Number(m[2]) : { 上旬: 5, 中旬: 15, 下旬: 25 }[m[3] as '上旬'];
    const y = month < postMonth ? year + 1 : year;
    const jpDate = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const kind: FutureEventKind = m[4]!.startsWith('チャンピオンズ')
      ? 'champions-meeting'
      : 'league-of-heroes';
    const label = m[5]!.trim();
    const courseLine = lines[i + 1] ?? '';
    const course = parseCourse(courseLine);
    const loose = /^(芝|ダート)\s*(短距離|マイル|中距離|長距離)/.exec(courseLine);
    const rule = /特殊ルール[：:](.+)/.exec(lines[i + 2] ?? '')?.[1];
    const parts = [
      m[3]
        ? `일본 ${month}월 ${m[3] === '上旬' ? '상순' : m[3] === '中旬' ? '중순' : '하순'}(대략)`
        : null,
      course
        ? null
        : loose
          ? `${loose[1] === '芝' ? '잔디' : '더트'} ${DISTANCE_KO[loose[2]!]}`
          : null,
      rule ? `특수 규칙: ${rule.replace('デバフなし', '디버프 없음')}` : null,
    ].filter(Boolean);
    out.push({
      id: `jp-${n.id}-s${out.length + 1}`,
      kind,
      name: `${KIND_KO[kind]}${label ? ` ${label}` : ''}`,
      nameJa: `${m[4]}${label}`,
      dates: { krDate: null, krEstimated: null, jpDate },
      durationDays: null,
      summary: parts.length ? parts.join(', ') : null,
      course:
        course ??
        (loose
          ? { trackName: null, distance: null, ground: loose[1] === '芝' ? 'turf' : 'dirt' }
          : null),
      incomeIds: [],
      sources: [
        { name: '우마무스메 일본 공식 공지(대전 레이스 일정)', url: noticeUrl(n.id), checkedAt },
      ],
    });
  }
  return out;
}

/** 요약: 본문 첫 문장(80자) */
function summarize(text: string): string | null {
  const first = text
    .split(/\n|。/)
    .map((s) => s.trim())
    .find((s) => s.length > 0);
  if (!first) return null;
  return first.length > 80 ? `${first.slice(0, 79)}…` : first;
}

/** HTML 본문 → 텍스트(태그 제거, 줄 정리) */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|h\d|li|tr|table|ul|ol)(\s[^>]*)?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');
}
