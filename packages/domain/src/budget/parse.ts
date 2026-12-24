/**
 * 스킬 구입 화면 글자(OCR 원문·직접 입력) → 구입 후보(SPB-02).
 * - 줄마다 스킬 이름을 모두 찾는다(한 줄에 2개 이상인 2열 배치도 처리, 현행은 하나만 잡았다).
 * - 같은 위치에서 겹치면 긴 이름이 이긴다("코너 회복○" > "회복○").
 * - 힌트 Lv·비용은 그 스킬 뒤 글자에서, 없으면 아래 줄(최대 3줄, 다른 스킬 이름이 나오면 멈춤)에서 읽는다.
 * OCR 결과는 사람이 확인해야 한다. 도감 기본 비용으로 화면 비용을 대신 채우지 않는다.
 */

/** 이름 대조용 정규화: NFKC, 공백·가운뎃점 제거, ◯〇 → ○, 소문자 */
export function normalizeSkillName(s: string): string {
  return mapNormalized(s).text;
}

/** 정규화 문자열과 각 글자가 원문 어디서 왔는지(원문 인덱스) */
function mapNormalized(s: string): { text: string; from: number[] } {
  let text = '';
  const from: number[] = [];
  let i = 0;
  for (const ch of s) {
    const n = ch
      .normalize('NFKC')
      .replace(/[\s·ㆍ]/g, '')
      .replace(/[◯〇]/g, '○')
      .toLowerCase();
    for (const c of n) {
      text += c;
      from.push(i);
    }
    i += ch.length;
  }
  return { text, from };
}

export interface NamedSkill {
  id: string;
  name: string;
  /** 구입 기본 비용(null = 구입 불가: 고유 등). 이름이 겹치면 구입 가능한 쪽을 고른다 */
  cost?: number | null;
}

export interface PurchaseRead {
  /** 하나로 정해진 스킬 id. 같은 이름이 여럿이면 null(options에서 고른다) */
  skillId: string | null;
  /** 같은 이름의 후보 id(하나면 [skillId]) */
  options: readonly string[];
  name: string;
  /** 힌트 Lv 0~5, 못 읽으면 null */
  hintLv: number | null;
  /** 화면에 보인 비용(Pt), 못 읽으면 null */
  screenCost: number | null;
  /** 근거 원문(이 스킬 부분 + 이어진 줄) */
  raw: string;
  /** 원문 줄 번호(0부터) */
  line: number;
}

/** 이름 사전: 정규화 이름(3글자 이상)과 잘못 읽힌 꼴(가운데 × → x) → 스킬 목록 */
export interface NameDictionary {
  readonly names: ReadonlyMap<string, readonly NamedSkill[]>;
  /** 가장 긴 정규화 이름 길이 */
  readonly maxLength: number;
}

/**
 * 이름 가운데의 ×를 글자 인식이 x로 읽는다('앵글링×스키밍' → '앵글링x스키밍', D182).
 * 한글·한자·가나 바로 뒤에 있고 글자가 이어지는 ×만 본다. 끝의 ×(등급)는 아니다
 */
const MIDDLE_TIMES = /(?<=[\p{sc=Hangul}\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー])×(?=\p{L})/gu;

export function buildNameDictionary(skills: readonly NamedSkill[]): NameDictionary {
  const names = new Map<string, NamedSkill[]>();
  let maxLength = 0;
  for (const s of skills) {
    const key = normalizeSkillName(s.name);
    if (key.length < 3) continue;
    const list = names.get(key);
    if (list) list.push(s);
    else names.set(key, [s]);
    maxLength = Math.max(maxLength, key.length);
  }
  // 화면 글자의 x를 ×로 바꾸면 2열 줄의 '플랜 X  직선 가속'까지 바뀌므로, 사전에 x로 읽힌 이름을 더한다.
  // 길이가 같아 원문 위치도 그대로다. 그 글자가 다른 스킬의 이름이면 그 스킬을 지킨다
  for (const [key, list] of [...names]) {
    const misread = key.replace(MIDDLE_TIMES, 'x');
    if (!names.has(misread)) names.set(misread, list);
  }
  return { names, maxLength };
}

interface Hit {
  start: number;
  end: number;
  key: string;
}

/** 정규화 줄에서 이름을 왼쪽부터, 같은 위치면 긴 것을 먼저 겹치지 않게 찾는다 */
function findNames(text: string, dict: NameDictionary): Hit[] {
  const hits: Hit[] = [];
  let i = 0;
  while (i < text.length) {
    let found: Hit | null = null;
    for (let len = Math.min(dict.maxLength, text.length - i); len >= 3; len--) {
      const key = text.slice(i, i + len);
      if (dict.names.has(key)) {
        found = { start: i, end: i + len, key };
        break;
      }
    }
    if (found) {
      hits.push(found);
      i = found.end;
    } else i++;
  }
  return hits;
}

const HINT = /(?:힌트\s*(?:레벨|렙|lv\.?)?|ヒント\s*(?:lv\.?)?|lv\.?)\s*[:：]?\s*([0-5])(?!\d)/gi;
const COST_TAIL = /(?:^|\s)(\d{1,4})\s*(?:pt|ポイント|포인트)?\s*$/i;
const NUMBER_ONLY = /^\s*(\d{1,4})\s*(?:pt|ポイント|포인트)?\s*$/i;

function readHint(s: string): number | null {
  HINT.lastIndex = 0;
  const m = HINT.exec(s);
  return m ? Number(m[1]) : null;
}

function allHints(s: string): number[] {
  return [...s.matchAll(HINT)].map((m) => Number(m[1]));
}

/** 힌트 표기를 지운 뒤 숫자 토큰(비용 후보) */
function numberTokens(s: string): number[] {
  return [
    ...s.replace(HINT, ' ').matchAll(/(?:^|\s)(\d{1,4})(?:\s*(?:pt|ポイント|포인트))?(?=\s|$)/gi),
  ].map((m) => Number(m[1]));
}

/** 이름이 겹칠 때: 구입 가능한(비용 있는) 스킬만 남기고, 그래도 여럿이면 모두 후보 */
function resolve(list: readonly NamedSkill[]): readonly NamedSkill[] {
  const buyable = list.filter((s) => s.cost != null);
  return buyable.length > 0 ? buyable : list;
}

/**
 * 구입 화면 글자 → 후보 목록. 입력은 줄 배열 또는 여러 줄 문자열(OCR `lines[].text` 그대로).
 * 사전은 미리 만든 것(buildNameDictionary)이나 스킬 목록을 넘긴다.
 */
export function parsePurchaseScreen(
  input: string | readonly string[],
  skills: NameDictionary | readonly NamedSkill[],
): PurchaseRead[] {
  const dict = 'names' in skills ? skills : buildNameDictionary(skills);
  const lines = (
    typeof input === 'string' ? input.split(/\r?\n/) : input.flatMap((l) => l.split(/\r?\n/))
  )
    .map((s) => s.trim())
    .filter(Boolean);
  const mapped = lines.map(mapNormalized);
  const hitsByLine = mapped.map((m) => findNames(m.text, dict));
  const out: PurchaseRead[] = [];
  for (let li = 0; li < lines.length; li++) {
    const hits = hitsByLine[li]!;
    if (hits.length === 0) continue;
    const line = lines[li]!;
    const from = mapped[li]!.from;
    const origStart = (h: Hit) => from[h.start]!;
    const origEnd = (h: Hit) => (h.end < from.length ? from[h.end]! : line.length);
    // 이어진 줄: 다음 스킬 이름이 나오기 전까지 최대 3줄
    const tail: string[] = [];
    for (let j = li + 1; j < Math.min(lines.length, li + 4); j++) {
      if (hitsByLine[j]!.length > 0) break;
      tail.push(lines[j]!);
    }
    const tailHints = tail.flatMap(allHints);
    const tailCosts = tail
      .map((t) => t.match(NUMBER_ONLY))
      .filter((m): m is RegExpMatchArray => m != null)
      .map((m) => Number(m[1]));
    // 한 줄에 여러 개면 아래 줄의 숫자를 순서대로 나눠 준다(2열 배치)
    const tailNumbers = hits.length > 1 ? tail.flatMap(numberTokens) : tailCosts;
    let hintCursor = 0;
    let costCursor = 0;
    hits.forEach((h, k) => {
      const next = hits[k + 1];
      const after = line.slice(origEnd(h), next ? origStart(next) : line.length);
      const segment = line.slice(origStart(h), next ? origStart(next) : line.length).trim();
      let hintLv = readHint(after);
      if (hintLv == null && hits.length === 1) hintLv = readHint(tail.join('\n'));
      else if (hintLv == null) hintLv = tailHints[hintCursor++] ?? null;
      const own = after.replace(HINT, ' ').match(COST_TAIL);
      let screenCost = own ? Number(own[1]) : null;
      if (screenCost == null) screenCost = tailNumbers[costCursor++] ?? null;
      const options = resolve(dict.names.get(h.key)!);
      out.push({
        skillId: options.length === 1 ? options[0]!.id : null,
        options: options.map((s) => s.id),
        name: options[0]!.name,
        hintLv,
        screenCost,
        raw: hits.length === 1 ? [line, ...tail].join('\n') : [segment, ...tail].join('\n'),
        line: li,
      });
    });
  }
  return out;
}

/** OCR 줄 조각(@uma/vision OcrLine과 같은 모양) */
export interface OcrFragment {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * OCR 조각을 화면의 가로줄로 다시 묶는다. 흩어진 글자 모드(PSM 11)는 2열 배치의 왼쪽·오른쪽을
 * 따로 돌려주므로, 세로 가운데가 줄 높이의 절반 안에 드는 조각을 왼쪽부터 이어 붙인다.
 */
export function joinOcrRows(fragments: readonly OcrFragment[]): string[] {
  const items = fragments
    .filter((f) => f.text.trim())
    .map((f) => ({ ...f, cy: (f.bbox.y0 + f.bbox.y1) / 2, h: Math.max(1, f.bbox.y1 - f.bbox.y0) }))
    .sort((a, b) => a.cy - b.cy);
  const rows: (typeof items)[] = [];
  for (const it of items) {
    const row = rows[rows.length - 1];
    const ref = row?.[0];
    if (ref && Math.abs(it.cy - ref.cy) <= Math.min(ref.h, it.h) / 2) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) =>
    r
      .sort((a, b) => a.bbox.x0 - b.bbox.x0)
      .map((f) => f.text.trim())
      .join('   '),
  );
}
