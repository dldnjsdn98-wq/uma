/**
 * 육성 화면 글자 해석(TRN-02·03): HUD 시기·의욕·힌트 문구, OCR 원문 대조용 비슷함.
 * 한국 서버 문구 기준. 게임 문구가 바뀌면 이 파일의 표만 고친다.
 */
import { normalizeText } from '@uma/core';

export const STAT_KEYS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;
export type StatName = (typeof STAT_KEYS)[number];

/** 스피드·스태미나·파워·근성·지능 순. 모르면 null */
export type StatValues = readonly (number | null)[];

export const MOODS = ['worst', 'bad', 'normal', 'good', 'best'] as const;
export type Mood = (typeof MOODS)[number];

/** 의욕 표시 문구. 최상·양호·보통·저조는 한국 서버 화면에서 확인(실기기 APK 107·108·130), 최악은 아직 확인 전 */
export const MOOD_LABELS: Readonly<Record<Mood, string>> = {
  best: '최상',
  good: '양호',
  normal: '보통',
  bad: '저조',
  worst: '최악',
};

/**
 * 의욕 글자 대조용 다른 표기: 일본판 직역(절호조 등)과 한국 서버의 다섯 단계 표기 후보(좋음·나쁨·최악).
 * 화면에 무엇이 나와도 읽도록 둘 다 받는다(실기기에서 최상을 절호조로 기대해 못 읽었다)
 */
const MOOD_ALIASES: Readonly<Record<Mood, readonly string[]>> = {
  best: ['최상', '절호조'],
  good: ['양호', '좋음', '호조'],
  normal: ['보통'],
  bad: ['저조', '나쁨', '부조'],
  worst: ['최악', '절부조'],
};

/** 육성 시기. turn은 1~72(3년 × 12개월 × 전반·후반), 파이널즈는 73~ */
export interface TrainingDate {
  year: 1 | 2 | 3 | 4;
  month: number;
  half: 0 | 1;
  turn: number;
}

export const YEAR_LABELS = ['주니어', '클래식', '시니어', '파이널즈'] as const;

/** 편집 거리 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[n]!;
}

/** 대조 키: NFKC·공백·기호 제거, 원문자·단계 표시(①·(1)·1회차) 제거 */
export function textKey(s: string): string {
  return normalizeText(
    s
      .replace(/[①-⑳]/g, '')
      .replace(/\(\d\)|\d+회차/g, '')
      // 가운뎃점류(・·ㆍ•)와 음표·별 같은 장식 기호
      .replace(/[·・ㆍ•♪♫☆★]/g, ''),
  );
}

/** 한글만 남긴 키(라틴·숫자를 잘못 읽은 제목 대조용) */
export const hangulKey = (s: string): string => textKey(s).replace(/[^가-힣]/g, '');

/** OCR이 흔히 틀리는 끝 등급 기호를 고친다: "()"·"("·")"·"0"·한글 "ㅇ"(NFKC면 초성, D187) → ○, "@"·"0@"·"©" → ◎ (한글 뒤에서만) */
export function fixGradeSymbol(s: string): string {
  return s
    .replace(/([가-힣])\s*(0?@|©|◎)[.\s]*$/, '$1◎')
    .replace(/([가-힣])\s*(\(\)|\(.?|\)|[oO0°ㅇ\u110b〇]|◯|○)[.\s]*$/, '$1○')
    .replace(/([가-힣])\s*[xX×]\s*$/, '$1×');
}

/**
 * 이름 대조 후보: 원문 먼저, 끝 기호 보정본은 다르면 그다음(리뷰 8: 트릭(앞)·트릭(뒤)·플랜 X·액셀X 같은 실제 이름이
 * 보정으로 깨졌다). 스킬·인자 이름을 사전과 대조하는 곳이 이 순서로 정확 일치를 찾는다(T04 인자 인식도 같은 규칙).
 * 끝에 붙은 문장 부호는 뗀 모양도 본다('악동,', D187). 부호가 진짜인 이름('KEEP IT REAL.')은 원문이 먼저 맞는다
 */
export function gradeSymbolCandidates(raw: string): string[] {
  const bare = raw.replace(/[\s,.、。·・:;'"`~-]+$/, '');
  return [...new Set([raw, fixGradeSymbol(raw), ...(bare ? [bare, fixGradeSymbol(bare)] : [])])];
}

/** 두 키의 비슷함 0~1. 한쪽이 다른 쪽에 들어 있으면(잘린 제목) 0.85 */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const sim = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  const short = a.length < b.length ? a : b;
  const long = a.length < b.length ? b : a;
  if (short.length >= 5 && long.includes(short)) return Math.max(sim, 0.85);
  return sim;
}

/** 주니어급 데뷔전 턴(6월 후반). 그 전 턴은 HUD에 "주니어급 데뷔 이전"으로만 나온다 */
export const DEBUT_TURN = 12;

/**
 * 주니어급 데뷔전 전("주니어급 데뷔 이전"): 시기 글자로는 턴을 가를 수 없다. 뒤의 글자는 잘못 읽을 수 있어 '데뷔'만 본다
 * (D372). 데뷔 뒤의 시기에는 '데뷔'가 없다
 */
export const isBeforeDebut = (text: string | null | undefined): boolean =>
  !!text && /데뷔/.test(text.normalize('NFKC').replace(/\s+/g, ''));

/** "클래식급 4월 후반" → { year: 2, month: 4, half: 1, turn: 32 }. 못 읽으면 null */
export function parseTrainingDate(
  text: string | null | undefined,
  /** 월을 못 읽었을 때 추정에 쓰는 직전 턴 */
  prevTurn?: number | null,
  /** HUD의 "N턴"(다음 목표까지 남은 턴). 데뷔 이전 턴 계산에 쓴다 */
  turnsLeft?: number | null,
): TrainingDate | null {
  if (!text) return null;
  const t = text.normalize('NFKC').replace(/\s+/g, '');
  if (/파이널|finals?/i.test(t)) {
    const round = /준결승|semi/i.test(t) ? 2 : /결승/.test(t) ? 3 : 1;
    return { year: 4, month: 0, half: 0, turn: 72 + round };
  }
  // 실기기: 첫 목표(데뷔전) 전에는 "주니어급 데뷔 이전". 남은 턴 = 데뷔전까지 → 턴 = 12 − 남은 턴
  if (isBeforeDebut(t)) {
    const turn =
      // 0은 쓰지 않는다(실기기 APK 109: 트레이닝 화면에서 남은 턴이 0으로 읽혀 턴 12로 뛰었다)
      turnsLeft != null && turnsLeft >= 1 && turnsLeft < DEBUT_TURN
        ? DEBUT_TURN - turnsLeft
        : prevTurn != null && prevTurn < DEBUT_TURN
          ? prevTurn
          : null;
    if (turn == null) return null;
    const mo = Math.floor((turn - 1) / 2) + 1;
    return { year: 1, month: mo, half: ((turn - 1) % 2) as 0 | 1, turn };
  }
  const yi = YEAR_LABELS.slice(0, 3).findIndex((y) => t.includes(y));
  const month = /(\d{1,2})월/.exec(t);
  const half = t.includes('후반') ? 1 : t.includes('전반') ? 0 : null;
  if (yi < 0 || half === null) return null;
  const year = (yi + 1) as 1 | 2 | 3;
  const m = month ? Number(month[1]) : NaN;
  if (m >= 1 && m <= 12)
    return { year, month: m, half, turn: (year - 1) * 24 + (m - 1) * 2 + half + 1 };
  // 월을 잘못 읽음(예: 11월 → 14월): 전반·후반이 직전 턴과 같으면 같은 화면을 다시 읽은 것으로 보고 같은 턴,
  // 다르면 바로 다음 턴(같은 해 안에서만). 리뷰 10: 예전에는 같은 반기면 2턴 앞으로 뛰었다
  if (prevTurn == null) return null;
  const next = (prevTurn - 1) % 2 === half ? prevTurn : prevTurn + 1;
  if (Math.floor((next - 1) / 24) !== yi) return null;
  const mo = Math.floor(((next - 1) % 24) / 2) + 1;
  return { year, month: mo, half, turn: next };
}

/** 의욕 자모 비슷함의 최소 */
const MOOD_MIN = 0.7;

/** 의욕 원문 → 단계. 못 읽으면 null */
export function parseMood(text: string | null | undefined): Mood | null {
  if (!text) return null;
  const t = textKey(text);
  if (!t) return null;
  // 정확히 들어 있는 것 중 가장 긴 것
  const order: Mood[] = ['best', 'worst', 'good', 'bad', 'normal'];
  // 긴 표기부터(절호조 ⊃ 호조)
  const labels = order
    .flatMap((m) => MOOD_ALIASES[m].map((l) => ({ m, k: textKey(l) })))
    .sort((a, b) => b.k.length - a.k.length);
  for (const { m, k } of labels) if (t.includes(k)) return m;
  // 두 글자뿐이라 한 글자만 틀려도 반이 다르다. 자모로 풀어, 앞뒤 잡티를 뺀 자리에서 가장 가까운 것을 고른다
  // ('최싱' → 최상). 다른 단계와 비슷하게 가까우면(최앙: 최상·최악) 모른다
  const sims = new Map<Mood, number>();
  for (const { m, k } of labels) {
    const want = k.normalize('NFD');
    for (let i = 0; i === 0 || i + k.length <= t.length; i++) {
      const sim = similarity(t.slice(i, i + k.length).normalize('NFD'), want);
      sims.set(m, Math.max(sims.get(m) ?? 0, sim));
    }
  }
  const [first, next] = [...sims].sort((x, y) => y[1] - x[1]);
  return first && first[1] >= MOOD_MIN && first[1] - (next?.[1] ?? 0) >= 0.1 ? first[0] : null;
}

/** 힌트 문구 해석 결과 */
export interface HintText {
  /** 스킬 이름 원문(정리 후) */
  name: string;
  /** 오른 단계(표시가 없으면 1) */
  delta: number;
}

/**
 * 힌트 획득 문구 → 스킬 이름과 오른 단계.
 * "외장 탱크의 힌트 Lv이 올랐다!", "『외장 탱크』 힌트 LV+2", "외장 탱크 힌트 레벨 2 상승"
 */
export function parseHintText(text: string | null | undefined): HintText | null {
  if (!text) return null;
  const t = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
  // 실기기 결과 문구: "힌트 Lv UP: 확실한 발걸음 +1" (이름이 '힌트' 뒤에 온다)
  const up = /힌트\s*L\s*[vV]\.?\s*U\s*P\s*[:：]?\s*(.+?)\s*(?:\+\s*(\d))?\s*!?$/.exec(t);
  if (up) {
    const name = up[1]!.replace(/[『』「」"'“”<>《》[\]]/g, '').trim();
    if (normalizeText(name).length < 2) return null;
    return { name, delta: up[2] ? Math.min(5, Math.max(1, Number(up[2]))) : 1 };
  }
  const at = t.search(/힌트/);
  if (at <= 0) return null;
  const name = t
    .slice(0, at)
    .replace(/[『』「」"'“”<>《》[\]]/g, '')
    .replace(/\s*의\s*$/, '')
    .trim();
  if (normalizeText(name).length < 2) return null;
  const rest = t.slice(at);
  const plus = /\+\s*(\d)/.exec(rest) ?? /(\d)\s*(?:단계|레벨)?\s*(?:상승|올)/.exec(rest);
  const delta = plus ? Math.min(5, Math.max(1, Number(plus[1]))) : 1;
  return { name, delta };
}

/** OCR 숫자 원문 → 정수(흔한 오인식 O→0, l→1 보정). 범위 밖이면 null */
export function parseNumber(text: string | null | undefined, max = 9999): number | null {
  if (!text) return null;
  const t = text
    .normalize('NFKC')
    .replace(/[oO]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/[^\d]/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}
