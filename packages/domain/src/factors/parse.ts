/**
 * 텍스트 해석·이름 보정·한 개체 안 병합(FAC-03·04).
 */
import type { FactorEntry, FactorStars } from '@uma/schema/factors';
import { normalizeFactorName, type FactorCatalog } from './catalog.ts';

export const isValidStars = (n: unknown): n is FactorStars =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 3;

/** 줄 끝 별 표기: ★2, 2성, 2★, ★★★ / ***, 공백 2 */
const STAR_SUFFIX = /(?:[★☆*]\s*([1-3])|([1-3])\s*(?:성|[★☆])|([★*]{1,3})|\s+([1-3]))\s*$/;

/** 이름에 바로 붙은 별 수('풀 스로틀2'). 앞이 숫자면 이름의 일부다('S2000', '… 204262') */
const ATTACHED_STARS = /(?<=[^\d\s])([1-3])$/;

/**
 * 한 줄의 이름과 별 수. isName(사전에 있는 이름인지)을 주면 이름에 바로 붙은 별 수도 읽고, 숫자로 끝나는 진짜 이름
 * ('U=ma2')은 나누지 않는다. 사진에서 읽은 글자는 끝의 숫자가 잡음일 수 있어 주지 않는다
 */
export function splitStars(
  line: string,
  isName?: (name: string) => boolean,
): { name: string; stars: FactorStars | null } {
  const raw = line.trim();
  if (isName?.(raw)) return { name: raw, stars: null };
  // 끝의 숫자를 떼면 아는 이름이면 그 숫자가 별이다('S2000 2', 'Do!sirak-magic☆2')
  const digit = isName && raw.match(/\s*([1-3])$/);
  if (digit && isName!(raw.slice(0, digit.index)))
    return { name: raw.slice(0, digit.index), stars: Number(digit[1]) as FactorStars };
  const m = raw.match(STAR_SUFFIX);
  if (!m) {
    const attached = isName ? raw.match(ATTACHED_STARS) : null;
    if (!attached) return { name: raw, stars: null };
    return { name: raw.slice(0, attached.index), stars: Number(attached[1]) as FactorStars };
  }
  const stars = Number(m[1] || m[2] || m[4] || m[3]!.length) as FactorStars;
  return { name: raw.slice(0, m.index).trim(), stars };
}

export interface ParseOptions {
  /** 출처 표시 */
  source?: string;
  /** 줄마다 id를 만든다(기본: `${source}:${i}`) */
  makeId?: (i: number) => string;
  origin?: FactorEntry['origin'];
  /** 인자 사전. 주면 '풀 스로틀2'처럼 빈칸 없는 별 수도 읽는다 */
  catalog?: Pick<FactorCatalog, 'get'>;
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
      const { name, stars } = splitStars(raw, opts.catalog && ((n) => !!opts.catalog!.get(n)));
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
/** 가운뎃점을 잘못 읽은 모양 */
const HYPHEN = /\s*[-‐‑–—−]\s*/g;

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
 * 가장 가까운 사전 이름들(정규화 후 편집 거리 ≤ 이름 길이의 25%, 최소 1). 거리가 같으면 모두 준다.
 * 끝의 ○를 놓친 이름은 ○를 뗀 모양과 견준다(D168): 기호와 글자 하나를 함께 놓쳐도 한 글자 차이로 센다.
 * 사전이 ○ 없는 이름을 그 인자로 볼 때만이다(◎도 있는 계열도 ○가 하나면 ○로 본다).
 */
function nearestFactorNames(key: string, catalog: FactorCatalog): ReadonlySet<string> {
  const limit = Math.max(1, Math.floor(key.length * 0.25));
  const graded = /[○◎×]$/.test(key);
  const best = new Set<string>();
  let bestD = limit + 1;
  if (key.length < 2) return best;
  const consider = (n: string, k: string) => {
    if (Math.abs(k.length - key.length) > limit) return;
    const d = editDistance(key, k);
    if (d > bestD || d > limit) return;
    if (d < bestD) best.clear();
    bestD = d;
    best.add(n);
  };
  for (const n of catalog.names()) {
    const k = normalizeFactorName(n);
    consider(n, k);
    if (graded || !k.endsWith('○')) continue;
    const bare = k.slice(0, -1);
    if (catalog.get(bare)?.name === n) consider(n, bare);
  }
  return best;
}

/**
 * 가장 가까운 사전 이름. 같은 거리가 둘 이상이면 고르지 않는다. 다만 끝 글자 하나만 다르고 같은 계열의 ○와 ◎만 남으면
 * ○로 본다('마일 직선이' → 마일 직선○, D179). ○ 없는 이름을 ○로 보는 것과 같은 기준이다.
 */
export function closestFactorName(name: string, catalog: FactorCatalog): string | null {
  const key = normalizeFactorName(name);
  const near = [...nearestFactorNames(key, catalog)];
  if (near.length < 2) return near[0] ?? null;
  if (/[○◎×x]$/.test(key)) return null;
  const bare = [...key].slice(0, -1).join('');
  const circle = catalog.get(bare)?.name;
  const pair = [`${bare}○`, `${bare}◎`];
  return circle?.endsWith('○') && near.every((n) => pair.includes(normalizeFactorName(n)))
    ? circle
    : null;
}

/** 한국어 OCR이 라틴 문자를 잘못 읽는 모양끼리 묶은 것. 정규화한 글자로 견준다(낱자모는 정규화하면 코드가 바뀐다) */
const LATIN_SHAPE = new Map(
  ['l1i|!ㅣㄴ', 'o0ㅇ', 's5$', 'b8', 'c6(<ㄷfg', 'j」'].flatMap((group) => {
    const [first, ...rest] = normalizeFactorName(group);
    return rest.map((c) => [c, first!] as const);
  }),
);
const shapeOf = (s: string) =>
  [...normalizeFactorName(s)].map((c) => LATIN_SHAPE.get(c) ?? c).join('');

/**
 * 라틴 문자가 든 이름을 글자 모양으로 찾는다('아사히배 65' → 아사히배 FS). 한글만 있는 이름은 견주지 않고, 가까운 이름이
 * 하나뿐일 때만 받는다.
 */
function closestByShape(name: string, catalog: FactorCatalog): string | null {
  const key = shapeOf(name);
  // 짧은 이름(SMS·SSS)은 모양이 똑같을 때만
  const limit = Math.floor(key.length * 0.25);
  let best: string[] = [];
  let bestD = limit + 1;
  for (const n of catalog.names()) {
    if (!/[A-Za-z]/.test(n)) continue;
    const k = shapeOf(n);
    if (Math.abs(k.length - key.length) > limit) continue;
    const d = editDistance(key, k);
    if (d < bestD) [best, bestD] = [[n], d];
    else if (d === bestD) best.push(n);
  }
  return best.length === 1 && bestD <= limit ? best[0]! : null;
}

/**
 * 읽은 그대로는 가까운 이름이 없을 때, 흔한 오인식을 고친 모양으로 한 번 더 찾는다(D179). 고친 글자가 실제로 든 이름만
 * 받는다: '-'나 'O'가 진짜 글자인 이름을 다른 이름으로 바꾸지 않게.
 */
function closestAfterFix(name: string, catalog: FactorCatalog): string | null {
  const dotted = name.replace(HYPHEN, '・');
  if (dotted !== name) {
    const near = closestFactorName(dotted, catalog);
    if (near && /[·・]/.test(near)) return near;
  }
  for (const [re, mark] of CIRCLE_MISREAD) {
    const near = re.test(name) ? closestFactorName(name.replace(re, mark), catalog) : null;
    if (near?.endsWith(mark)) return near;
  }
  return closestByShape(name, catalog);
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
  const near = closestFactorName(row.name, catalog) ?? closestAfterFix(row.name, catalog);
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
      // 하나라도 직접 넣었거나 고친 줄이면 그 표시를 지킨다(다시 읽은 값으로 바꾸지 않게)
      ...(f.origin === 'manual' ? { origin: f.origin } : {}),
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
