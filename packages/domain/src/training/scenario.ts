/**
 * 육성 시나리오 선택(TRN-01): 데이터(`scenarios.json`)를 출시 표시 규칙(DOM-08)으로 거르고,
 * 저장된 덱의 scenario 값(새 id 또는 예전 앱의 이름 문자열)을 시나리오로 되읽는다.
 */
import { normalizeText } from '@uma/core';
import type { TrainingScenario } from '@uma/schema/data';
import { isListed } from '../kr-release/index.ts';
import { similarity, textKey } from './text.ts';

const key = (s: string) => normalizeText(s);

/** 저장값 → 시나리오. id, 한국 이름, 별칭(예전 문구 "URA 파이널즈"·"프로젝트 L'Arc" 등) 순으로 찾는다. 없으면 null */
export function resolveScenario(
  value: string | null | undefined,
  items: readonly TrainingScenario[],
): TrainingScenario | null {
  if (!value) return null;
  const byId = items.find((s) => s.id === value);
  if (byId) return byId;
  const k = key(value);
  if (!k) return null;
  return items.find((s) => key(s.nameKo) === k || s.aliases.some((a) => key(a) === k)) ?? null;
}

/** 화면에서 읽은 시나리오 이름의 최소 비슷함 */
const SCENARIO_MATCH_MIN = 0.7;
/** 읽은 글자 안에서 찾을 이름의 최소 글자 수. 더 짧으면(온천, 메카) 우연히 들어 있을 수 있다 */
const SCENARIO_PART_MIN = 3;
/** 이름의 한 줄로 볼 최소 글자 수와 비슷함(네 글자면 똑같아야 하고, 길면 한두 글자를 잘못 읽어도 된다) */
const SCENARIO_LINE_MIN = 4;
const SCENARIO_LINE_SAME = 0.8;

/**
 * 화면에서 읽은 이름 → 시나리오. 한두 글자를 잘못 읽어도 찾고, 뚜렷하지 않으면 null.
 * 화면에는 정식 이름이 나온다('무인도에 어서 오세요'). 자료에 짧은 이름만 있으면, 읽은 글자에 이름이 들어 있는
 * 시나리오가 하나뿐일 때 그것으로 본다(D166)
 */
export function matchScenario(
  raw: string,
  items: readonly TrainingScenario[],
): TrainingScenario | null {
  const exact = resolveScenario(raw, items);
  if (exact) return exact;
  const want = textKey(raw);
  const [first, next] = items
    .map((s) => ({
      s,
      score: Math.max(...[s.nameKo, ...s.aliases].map((n) => similarity(want, textKey(n)))),
    }))
    .sort((a, b) => b.score - a.score);
  if (first && first.score >= SCENARIO_MATCH_MIN && first.score - (next?.score ?? 0) >= 0.1)
    return first.s;
  const having = (test: (name: string) => boolean) =>
    items.filter((s) => [s.nameKo, ...s.aliases].map(textKey).some(test));
  const inside = having((n) => n.length >= SCENARIO_PART_MIN && want.includes(n));
  if (inside.length) return inside.length === 1 ? inside[0]! : null;
  // 화면은 긴 이름을 두 줄로 적고 인식기는 그중 한 줄만 읽는다: 이름의 앞부분이나 뒷부분이면 그것이다
  const size = want.length;
  if (size < SCENARIO_LINE_MIN) return null;
  const line = having(
    (n) =>
      n.length > size &&
      [n.slice(0, size), n.slice(-size)].some((x) => similarity(want, x) >= SCENARIO_LINE_SAME),
  );
  return line.length === 1 ? line[0]! : null;
}

export interface ScenarioListOptions {
  /** '미출시 포함' 설정 */
  includeUpcoming: boolean;
  /** 오늘(KST) */
  today: string;
  /** 지금 덱에 저장된 값(목록 조건과 관계없이 항상 보인다) */
  current?: string | null;
}

/**
 * 고를 수 있는 시나리오: 출시(또는 출시 추정)된 것만(미출시 포함이면 전부), 최신 출시가 위.
 * 지금 저장된 시나리오는 걸러져도 남긴다(고른 값이 사라지지 않게).
 */
export function scenarioOptions(
  items: readonly TrainingScenario[],
  opts: ScenarioListOptions,
): TrainingScenario[] {
  const current = resolveScenario(opts.current, items);
  return items
    .filter(
      (s) =>
        s.id === current?.id ||
        isListed(s.dates, { includeUpcoming: opts.includeUpcoming, today: opts.today }),
    )
    .sort((a, b) => b.order - a.order);
}
