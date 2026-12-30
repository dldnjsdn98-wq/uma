/**
 * 스킬 획득 화면 사진 → 구입 후보. 글자의 자리(줄 상자)로 이름·힌트·비용을 짝짓는다.
 *
 * 화면은 이름 줄 아래에 설명 글이 오고, 오른쪽에 힌트 말풍선(이름과 같은 높이)과 비용(조금 아래)이 있다.
 * 줄 순서로만 읽으면 비용이 설명 글 옆에 붙고 말풍선은 앞 스킬의 것처럼 보인다.
 * 숫자를 잘못 넣느니 비운다: 자리가 맞고 그 스킬의 비용으로 나올 수 있는 값일 때만 받는다.
 */
import {
  COST_TAIL,
  groupRows,
  HINT,
  joinFragments,
  mapNormalized,
  namesIn,
  OWNED_MARK,
  readHint,
  resolve,
  type NameDictionary,
  type OcrFragment,
  type PurchaseRead,
} from './parse.ts';
import { hintLvsForCost, isPossibleCost, type BudgetSkills } from './prepare.ts';

/**
 * 거리 기준(이름 한글 한 글자 폭의 배수). 카드 간격은 설명을 켜면 약 10배, 끄면 약 6.7배다.
 * 상자 높이는 테두리나 그림이 붙으면 두 배까지 부풀어, 다음 카드에 닿을 수 있어 쓰지 않는다
 */
const NEAR = {
  /** 이만큼 떨어진 조각은 다른 칸이다(이름과 말풍선, 2열). 줄 높이 기준 */
  column: 3,
  /** 비용·'획득 완료'의 세로 자리: 이름 아래 약 3.3배, 설명을 끄면 약 1.5배 */
  cost: { from: -1.2, to: 4.5 },
  /** 말풍선의 세로 자리: 이름과 같은 높이, 설명을 끄면 약 1배 위 */
  hint: { from: -2.5, to: 1.5 },
  /** 비용과 설명 글 사이의 가로 틈 */
  gap: 1,
} as const;

/** 글자 폭으로 잰 한글 한 글자의 크기(영문·숫자는 약 절반, 띄어쓰기는 약 1/3) */
function glyphSize(f: OcrFragment): number {
  let units = 0;
  for (const ch of f.text.trim())
    units += /\s/.test(ch) ? 0.35 : /[\p{sc=Latin}\p{P}\p{N}]/u.test(ch) ? 0.5 : 1;
  return (f.bbox.x1 - f.bbox.x0) / Math.max(1, units);
}

/** 한 화면의 이름은 글자 크기가 같다. 옆 그림이 붙어 넓게 읽힌 상자는 다른 이름에 맞춰 줄인다 */
function unitsOf(names: readonly OcrFragment[]): number[] {
  const sizes = names.map(glyphSize);
  const typical = [...sizes].sort((a, b) => a - b)[Math.floor((sizes.length - 1) / 2)] ?? 0;
  return sizes.map((s) => Math.min(s, typical * 1.25));
}

const cy = (f: OcrFragment) => (f.bbox.y0 + f.bbox.y1) / 2;

/** 말풍선 '힌트 Lv 3'. 작은 글자라 가운데가 뭉개져도('힌트ㄴ# 3') 끝 숫자를 읽는다 */
const BUBBLE = /^\D{0,2}힌트\D{0,6}([0-5])\D?$/;
/** 비용 칸: 앞뒤의 −·+ 단추가 글자로 읽혀 붙는다('본 126', '분 160 (에') */
const COST_BOX = /^\D{0,3}(\d{2,4})(?:\s\D{0,3})?$/;
/** 낱말이 든 글자(설명 글) */
const TEXT = /\p{L}{2}/u;
/** 비용 칸 둘레의 표시(말풍선의 '힌트 Lv 1'·'10% OFF', '획득 완료'). 설명 글이 아니다 */
const LABEL = /힌트|off|획득/i;
const isProse = (f: OcrFragment) => TEXT.test(f.text) && !LABEL.test(f.text);

/** 조각들을 넓은 틈에서 나눈다 */
function columns<T extends OcrFragment>(row: readonly T[]): T[][] {
  const out: T[][] = [];
  for (const f of row) {
    const prev = out.at(-1)?.at(-1);
    const h = prev ? Math.min(prev.bbox.y1 - prev.bbox.y0, f.bbox.y1 - f.bbox.y0) : 0;
    if (prev && f.bbox.x0 - prev.bbox.x1 < NEAR.column * h) out.at(-1)!.push(f);
    else out.push([f]);
  }
  return out;
}

/**
 * 이 이름의 카드에 들 수 있는 조각. 2열 배치면 같은 높이의 오른쪽 이름부터는 옆 카드다(D252).
 */
function cardArea(
  name: OcrFragment,
  unit: number,
  names: readonly OcrFragment[],
  fragments: readonly OcrFragment[],
): readonly OcrFragment[] {
  const beside = names.filter((n) => {
    const d = Math.abs(cy(n) - cy(name)) / unit;
    return n.bbox.x0 > name.bbox.x1 && d <= NEAR.cost.to;
  });
  const right = Math.min(...beside.map((n) => n.bbox.x0));
  return beside.length ? fragments.filter((f) => f.bbox.x0 < right) : fragments;
}

/** 이름 상자를 기준으로 자리가 맞는 비용. 후보가 서로 다르면 고르지 않는다 */
function costNear(
  name: OcrFragment,
  unit: number,
  fragments: readonly OcrFragment[],
  fits: (cost: number) => boolean,
): number | null {
  const inCard = fragments.filter((f) => {
    const d = (cy(f) - cy(name)) / unit;
    return f !== name && d >= NEAR.cost.from && d <= NEAR.cost.to;
  });
  const found = new Set<number>();
  for (const f of inCard) {
    const m = f.text.trim().match(COST_BOX);
    if (!m || !fits(Number(m[1]))) continue;
    // 설명 글 속의 숫자가 아니려면 이름과 모든 설명 줄보다 오른쪽에 떨어져 있어야 한다
    const left = f.bbox.x0 - NEAR.gap * unit;
    const inText = inCard.some(
      (t) => t !== f && isProse(t) && t.bbox.x0 < f.bbox.x0 && t.bbox.x1 > left,
    );
    if (name.bbox.x1 <= left && !inText) found.add(Number(m[1]));
  }
  return found.size === 1 ? [...found][0]! : null;
}

/** 비용 자리에 '획득 완료'가 있는지 */
function ownedNear(name: OcrFragment, unit: number, fragments: readonly OcrFragment[]): boolean {
  return fragments.some((f) => {
    const d = (cy(f) - cy(name)) / unit;
    return (
      OWNED_MARK.test(f.text) &&
      f.bbox.x0 > name.bbox.x1 &&
      d >= NEAR.cost.from &&
      d <= NEAR.cost.to
    );
  });
}

function hintNear(
  name: OcrFragment,
  unit: number,
  fragments: readonly OcrFragment[],
): number | null {
  const found = new Set<number>();
  for (const f of fragments) {
    const d = (cy(f) - cy(name)) / unit;
    if (f.bbox.x0 <= name.bbox.x1 || d < NEAR.hint.from || d > NEAR.hint.to) continue;
    const m = f.text.trim().match(BUBBLE);
    if (m) found.add(Number(m[1]));
  }
  return found.size === 1 ? [...found][0]! : null;
}

/**
 * 스킬 획득 화면의 OCR 조각(사진 한 장) → 후보 목록. 못 읽은 힌트·비용은 null이다.
 * 비용이 있으면 힌트 Lv와 서로 맞는지 보고, 비용만으로 Lv가 하나로 정해지면 그것을 쓴다.
 */
export function readPurchasePhoto(
  fragments: readonly OcrFragment[],
  dict: NameDictionary,
  skills: BudgetSkills,
): PurchaseRead[] {
  const rows = groupRows(fragments);
  const found = rows.flatMap((row, line) =>
    columns(row).flatMap((column) => {
      const text = joinFragments(column);
      const mapped = mapNormalized(text);
      const hits = namesIn(text, mapped, dict);
      const at = (i: number) => (i < mapped.from.length ? mapped.from[i]! : text.length);
      return hits.map((h, k) => {
        // 이름이 든 조각(이어 붙인 글자에서의 자리로 찾는다)
        let offset = 0;
        const box = column.find((f) => (offset += f.text.trim().length + 3) > at(h.start))!;
        const after = text.slice(at(h.end), hits[k + 1] ? at(hits[k + 1]!.start) : text.length);
        return { h, line, box, after };
      });
    }),
  );
  const names = found.map((x) => x.box);
  const units = unitsOf(names);
  return found.map(({ h, line, box, after }, k) => {
    const unit = units[k]!;
    const area = cardArea(box, unit, names, fragments);
    const options = resolve(dict.names.get(h.key)!);
    const levels = (cost: number) => [
      ...new Set(options.flatMap((s) => hintLvsForCost(skills, s.id, cost))),
    ];
    const fits = (cost: number) => options.some((s) => isPossibleCost(skills, s.id, cost));
    const inline = after.replace(HINT, ' ').match(COST_TAIL);
    const inlineCost = inline && fits(Number(inline[1])) ? Number(inline[1]) : null;
    const screenCost = inlineCost ?? costNear(box, unit, area, fits);
    let hintLv = readHint(after) ?? hintNear(box, unit, area);
    if (screenCost != null) {
      const possible = levels(screenCost);
      if (possible.length === 1) hintLv = possible[0]!;
      else if (possible.length && hintLv != null && !possible.includes(hintLv)) hintLv = null;
    }
    // 비용이 보이면 아직 안 산 스킬이다(표시는 이웃 카드의 것)
    const owned = screenCost == null && ownedNear(box, unit, area);
    const next = found.slice(k + 1).find((x) => x.line > line)?.line ?? rows.length;
    return {
      skillId: options.length === 1 ? options[0]!.id : null,
      options: options.map((s) => s.id),
      name: options[0]!.name,
      hintLv: owned ? null : hintLv,
      screenCost,
      ...(owned ? { owned } : {}),
      raw: rows
        .slice(line, Math.min(next, line + 6))
        .map(joinFragments)
        .join('\n'),
      line,
    };
  });
}
