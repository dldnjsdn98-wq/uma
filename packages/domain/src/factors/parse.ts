/**
 * 텍스트 해석·이름 보정·한 개체 안 병합(FAC-03·04).
 */
import type { FactorEntry, FactorStars } from '@uma/schema/factors';
import { normalizeFactorName, type FactorCatalog } from './catalog.ts';

export const isValidStars = (n: unknown): n is FactorStars =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 3;

/** 줄 끝 별 표기: ★2, 2성, 2★, ★★★ / ***, 공백 2 */
const STAR_SUFFIX = /(?:[★☆*]\s*([1-3])|([1-3])\s*(?:성|[★☆])|([★*]{1,3})|\s+([1-3]))\s*$/;

/** 한 줄의 이름과 별 수 */
export function splitStars(line: string): { name: string; stars: FactorStars | null } {
  const raw = line.trim();
  const m = raw.match(STAR_SUFFIX);
  if (!m) return { name: raw, stars: null };
  const stars = Number(m[1] || m[2] || m[4] || m[3]!.length) as FactorStars;
  return { name: raw.slice(0, m.index).trim(), stars };
}

export interface ParseOptions {
  /** 출처 표시 */
  source?: string;
  /** 줄마다 id를 만든다(기본: `${source}:${i}`) */
  makeId?: (i: number) => string;
  origin?: FactorEntry['origin'];
}

/**
 * "이름 별수" 줄 목록 → 인자 행(확인 전). 빈 줄·이름 없는 줄은 버린다.
 * 예: "가을 우마무스메○ 2", "터다지기 ★★★", "스피드 3성"
 */
export function parseFactorText(text: string, opts: ParseOptions = {}): FactorEntry[] {
  const source = opts.source ?? '텍스트';
  const out: FactorEntry[] = [];
  String(text)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((raw, i) => {
      const { name, stars } = splitStars(raw);
      if (!name) return;
      out.push({
        id: opts.makeId ? opts.makeId(i) : `${source}:${i}`,
        name: name.slice(0, 200),
        stars,
        reviewed: false,
        sources: [source],
        raw: raw.slice(0, 400),
        origin: opts.origin ?? 'text',
      });
    });
  return out;
}

/** OCR이 이름 끝에 붙이는 잡음 기호 */
const TRAILING_NOISE = /[;:,@.ㅇ0O]+$/;
/** OCR이 끝의 ○·◎를 잘못 읽은 모양(앞에서부터 시도) */
const CIRCLE_MISREAD: readonly [RegExp, string][] = [
  [/\s*(?:\(\s*_?\s*\)?|\)|[oO0ㅇ°])$/, '○'],
  [/\s*(?:[@©®◉⊙]|\(\(\s*\)\)|\(@\))$/, '◎'],
  [/\s*[@©®]$/, '○'],
];

/** 편집 거리(글자 단위) */
export function editDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++)
      cur[j] = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[y.length]!;
}

/**
 * 가장 가까운 사전 이름(정규화 후 편집 거리 ≤ 이름 길이의 25%, 최소 1). 같은 거리가 둘 이상이면 고르지 않는다.
 * 끝의 ○를 놓친 이름은 ○를 뗀 모양과 견준다(D168): 기호와 글자 하나를 함께 놓쳐도 한 글자 차이로 센다.
 * 사전이 ○ 없는 이름을 그 인자로 볼 때만이다(◎도 있는 계열도 ○가 하나면 ○로 본다).
 */
export function closestFactorName(name: string, catalog: FactorCatalog): string | null {
  const key = normalizeFactorName(name);
  if (key.length < 2) return null;
  const limit = Math.max(1, Math.floor(key.length * 0.25));
  const graded = /[○◎×]$/.test(key);
  let best: string | null = null;
  let bestD = limit + 1;
  let tie = false;
  const consider = (n: string, k: string) => {
    if (Math.abs(k.length - key.length) > limit) return;
    const d = editDistance(key, k);
    if (d < bestD) {
      best = n;
      bestD = d;
      tie = false;
    } else if (d === bestD && n !== best) tie = true;
  };
  for (const n of catalog.names()) {
    const k = normalizeFactorName(n);
    consider(n, k);
    if (graded || !k.endsWith('○')) continue;
    const bare = k.slice(0, -1);
    if (catalog.get(bare)?.name === n) consider(n, bare);
  }
  return best && !tie ? best : null;
}

/**
 * 사전 정식명으로 보정한 후보(FAC-03). 보정하면 확인 상태를 푼다(후보로만 제시).
 * - exact: 그대로 일치 / trimmed: 끝 기호를 떼거나 ○·◎ 오인식을 고쳐 일치 / fuzzy: 가장 가까운 이름
 */
export function suggestFactorName<T extends Pick<FactorEntry, 'name' | 'reviewed'>>(
  row: T,
  catalog: FactorCatalog,
): T & Pick<FactorEntry, 'nameMethod'> {
  const exact = catalog.get(row.name);
  if (exact) return { ...row, name: exact.name, reviewed: false, nameMethod: 'exact' };
  const fixed =
    CIRCLE_MISREAD.map(([re, mark]) =>
      re.test(row.name) ? catalog.get(row.name.replace(re, mark)) : undefined,
    ).find(Boolean) ?? catalog.get(row.name.replace(TRAILING_NOISE, ''));
  if (fixed) return { ...row, name: fixed.name, reviewed: false, nameMethod: 'trimmed' };
  const near = closestFactorName(row.name, catalog);
  return near ? { ...row, name: near, reviewed: false, nameMethod: 'fuzzy' } : row;
}

/**
 * 한 개체 안에서만 같은 인자를 합친다(개체끼리는 합치지 않는다).
 * 별 수가 다르면 별 수를 비우고 충돌로 표시한다(확인 해제).
 */
export function mergeFactors(
  rows: readonly FactorEntry[],
  catalog: FactorCatalog,
): { factors: FactorEntry[]; duplicates: number } {
  const map = new Map<string, FactorEntry>();
  let duplicates = 0;
  for (const row of rows) {
    const name = catalog.get(row.name)?.name ?? row.name.trim();
    const key = normalizeFactorName(name);
    if (!key) continue;
    const f: FactorEntry = {
      ...row,
      name,
      stars: isValidStars(row.stars) ? row.stars : null,
      sources: [...(row.sources ?? [])],
    };
    const old = map.get(key);
    if (!old) {
      map.set(key, f);
      continue;
    }
    duplicates++;
    const merged: FactorEntry = {
      ...old,
      sources: [...new Set([...old.sources, ...f.sources])].slice(0, 20),
    };
    const variants = [...new Set([...(old.variants ?? [old.stars]), ...(f.variants ?? [f.stars])])];
    if (variants.length > 1) {
      merged.stars = null;
      merged.variants = variants;
      merged.reviewed = false;
      merged.conflict = true;
    } else merged.reviewed = old.reviewed && f.reviewed;
    map.set(key, merged);
  }
  return { factors: [...map.values()], duplicates };
}
