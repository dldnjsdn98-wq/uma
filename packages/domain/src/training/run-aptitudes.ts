/** 이번 육성의 적성(T25): 카드의 적성 + 연결한 부모와 조부모의 적성 인자. 사용자가 고친 값이 언제나 먼저다 */
import type { CardAptitudes } from '@uma/schema/data';
import {
  APTITUDE_KEYS,
  aptitudeKeyOf,
  GRADE_A,
  startAptitudes,
  type AptitudeKey,
  type RedFactor,
} from '../grades/index.ts';
import type { FactorLike } from './deck-skills.ts';
import type { AptitudeEdits } from './session-types.ts';

export interface RunAptitudes {
  values: CardAptitudes;
  /**
   * 칸마다 어디서 왔는지. factor = 인자로 오름, least = 모르는 부모나 조부모가 있어 더 높을 수 있음(factor이기도 하다),
   * edited = 사용자가 고침
   */
  from: Readonly<Record<AptitudeKey, 'card' | 'factor' | 'least' | 'edited'>>;
}

/** 부모 한 명: 그 개체의 인자와 조부모 둘의 인자(모르면 null) */
export interface ParentFactors {
  factors: readonly FactorLike[];
  parents: readonly (readonly FactorLike[] | null)[];
}

/** 개체의 적성 인자. 한 개체에 하나뿐이라, 못 찾았거나 여럿으로 읽혔으면 모름(null) */
function redOf(factors: readonly FactorLike[]): RedFactor | null {
  const found = new Map<AptitudeKey, number>();
  for (const f of factors) {
    const key = aptitudeKeyOf(f.name);
    const kind = f.category ?? f.colorCategory;
    if (!key || f.stars == null || (kind && kind !== 'aptitude')) continue;
    found.set(key, f.stars);
  }
  const [only] = found;
  return only && found.size === 1 ? { type: only[0], stars: only[1] } : null;
}

/** 고친 값만 남긴다. 기록은 느슨하게 저장하므로 모양이 다른 것은 버린다 */
export function cleanAptitudes(edits: unknown): AptitudeEdits {
  const from = (edits ?? {}) as Partial<Record<AptitudeKey, unknown>>;
  return Object.fromEntries(
    APTITUDE_KEYS.flatMap((k) => {
      const v = from[k];
      return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 8 ? [[k, v]] : [];
    }),
  );
}

/** 부모를 연결하지 않았고 고친 것도 없으면 카드의 적성 그대로다 */
export function runAptitudes(
  card: CardAptitudes,
  parents: readonly (ParentFactors | null)[],
  edits: AptitudeEdits = {},
): RunAptitudes {
  const linked = parents.some(Boolean);
  // 부모 둘과 조부모 넷
  const reds = [0, 1].flatMap((i) => {
    const p = parents[i];
    return [p?.factors, p?.parents[0], p?.parents[1]].map((f) => (f ? redOf(f) : null));
  });
  const start = linked ? startAptitudes(card, reds) : card;
  const missing = reds.includes(null);
  const values = { ...card };
  const from = {} as Record<AptitudeKey, RunAptitudes['from'][AptitudeKey]>;
  for (const k of APTITUDE_KEYS) {
    const edit = edits[k];
    values[k] = edit ?? start[k];
    from[k] =
      edit != null
        ? 'edited'
        : !linked
          ? 'card'
          : missing && start[k] < GRADE_A
            ? 'least'
            : start[k] > card[k]
              ? 'factor'
              : 'card';
  }
  return { values, from };
}
