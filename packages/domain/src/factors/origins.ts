/**
 * 흰 인자의 출처와 본육성과의 겹침(FAC-12). 보여 주기만 하고 점수·판정에는 쓰지 않는다.
 *
 * - 게임 결과 화면에는 출처가 나오지 않는다. 그래서 얻을 수 있는 길을 모두 주고 하나로 단정하지 않는다.
 * - 같은 계열(◎·○, 금색 상위 스킬)에서 얻는 길도 그 인자의 길로 본다. 약점 스킬(×, '언덕 서투름' 등)은
 *   같은 계열이어도 서로 다른 스킬로 본다.
 */
import type { Card, Support } from '@uma/schema/data';
import { FACTOR_TONE } from '@uma/schema/factors';
import type { SkillGrade } from '@uma/schema/goal';
import { acquisition, type AcquireRoute } from '../deck/index.ts';
import type { SkillEntry, SkillIndex } from '../skills/index.ts';
import type { ClassifiedFactor } from './evaluate.ts';

/** 스킬을 얻을 수 있는 길 하나 */
export type OriginRoute =
  | { kind: 'support'; cardId: string; via: 'hint' | 'event' }
  | { kind: 'trainee'; cardId: string; via: 'innate' | 'awakening' | 'event' }
  | { kind: 'scenario'; scenarioId: string }
  | { kind: 'inherit'; individualId: string };
export type OriginKind = OriginRoute['kind'];

type SupportLike = Pick<Support, 'id' | 'hintSkills' | 'eventSkills'>;
type CardLike = Pick<Card, 'id' | 'skills'>;

/** 흰 인자를 가진 개체. skillIds는 `factorSkillIds`로 만든다 */
export interface FactorHolder {
  id: string;
  skillIds: readonly string[];
}

export interface RaisingSources {
  supports: readonly SupportLike[];
  trainee: CardLike | null;
  /** 시나리오와 그 시나리오가 주는 스킬(다른 길이 있을 수도 있다). 시나리오를 모르거나 표가 없으면 null */
  scenario: { id: string; skillIds: readonly string[] } | null;
  parents: readonly FactorHolder[];
  /** 육성 기록에서 힌트를 받은 스킬 */
  hintSkillIds: readonly string[];
}

export interface FactorOrigin {
  /** 얻을 수 있는 길 전부. 비었으면 '모름' */
  routes: OriginRoute[];
  /** 육성 기록에 이 스킬(같은 계열)의 힌트가 있다 */
  hinted: boolean;
}

/**
 * - `covered`: 주자의 초기 스킬이라 빼도 된다
 * - `awakening`: 주자의 각성 스킬(각성 Lv은 모른다)
 * - `chance`: 카드·이벤트·조부모에서 얻을 수도 있다
 * - `keep`: 목표 스킬인데 다른 길이 없다(주자와 본육성 덱을 둘 다 알 때만)
 * - `target`: 목표 스킬인데 주자나 본육성 덱을 몰라 다른 길이 있는지 모른다
 * - `none`: 목표 스킬이 아니고 겹치지도 않는다
 */
export type OverlapKind = 'covered' | 'awakening' | 'chance' | 'keep' | 'target' | 'none';

export interface MainRunSources {
  runner: CardLike | null;
  /** 본육성 덱 */
  supports: readonly SupportLike[];
  /** 조부모 = 이 개체의 부모 */
  grandparents: readonly FactorHolder[];
  /** 목표 등급. 목표가 없으면 늘 'none' */
  gradeOf: (skillId: string) => SkillGrade;
  /** 사용자가 필수로 정한 스킬. 코스에 맞지 않으면 등급은 '불필요'일 수 있다 */
  required?: ReadonlySet<string>;
}

export interface FactorOverlap {
  kind: OverlapKind;
  /** 본육성에서 얻을 수 있는 길 전부 */
  routes: OriginRoute[];
  /** 이 스킬이나 같은 계열이 목표에 도움이 되거나 사용자가 필수로 정했다 */
  useful: boolean;
}

const isWeakness = (s: Pick<SkillEntry, 'name' | 'harm'>) =>
  s.harm === 'penalty' || s.name.endsWith('×');

/**
 * 출처를 따질 흰 인자의 스킬 id. 아니면 null:
 * 청·적·녹 인자, 경기장(레이스)·시나리오 능력치·유전자·각성처럼 스킬이 아닌 인자, 사전에 없는 이름.
 */
export function factorSkillId(
  row: Pick<ClassifiedFactor, 'category' | 'known'>,
  index: SkillIndex,
): string | null {
  if (FACTOR_TONE[row.category] !== 'skill' || row.category === 'race') return null;
  // 이름이 스킬과 조금 다른 인자('아오하루 점화・속＋', '레커멘드')는 도감의 힌트 스킬로 찾는다
  const { known } = row;
  const id = known?.skill?.id ?? (known?.category === 'skill' ? known.hintSkillIds[0] : undefined);
  return id !== undefined && index.byId(id)?.factorEligible ? id : null;
}

/** 개체의 흰 인자 스킬 id(중복 없음) */
export const factorSkillIds = (
  rows: readonly Pick<ClassifiedFactor, 'category' | 'known'>[],
  index: SkillIndex,
): string[] => [
  ...new Set(rows.map((r) => factorSkillId(r, index)).filter((id): id is string => id !== null)),
];

/** 같은 길로 볼 스킬(자기 포함): 같은 계열에서 약점 스킬을 뺀 것. 약점 스킬이면 자기뿐 */
export function kinOf(skillId: string, index: SkillIndex): readonly string[] {
  const self = index.byId(skillId);
  if (!self || isWeakness(self)) return [skillId];
  return index.family(skillId).filter((id) => {
    const s = index.byId(id);
    return s !== undefined && !isWeakness(s);
  });
}

function originRoute(r: AcquireRoute): OriginRoute | null {
  switch (r.kind) {
    case 'hint':
    case 'event':
      return { kind: 'support', cardId: r.source, via: r.kind };
    case 'innate':
    case 'awakening':
      return { kind: 'trainee', cardId: r.source, via: r.kind };
    case 'cardEvent':
      return { kind: 'trainee', cardId: r.source, via: 'event' };
    // 고유·진화는 흰 인자가 되지 않는다
    case 'unique':
    case 'evolution':
      return null;
  }
}

const routeKey = (r: OriginRoute) => JSON.stringify(Object.values(r));

/** 카드·육성마와 개체의 흰 인자에서 얻는 길을 찾는 함수(카드 스킬 표를 한 번만 만든다) */
function routeFinder(
  supports: readonly SupportLike[],
  card: CardLike | null,
  holders: readonly FactorHolder[],
) {
  const table = acquisition(supports, card);
  const owned = holders.map((h) => ({ id: h.id, skills: new Set(h.skillIds) }));
  return (kin: readonly string[]): OriginRoute[] => {
    const found = [
      ...kin.flatMap((id) => (table.get(id) ?? []).map(originRoute)).filter((r) => r !== null),
      ...owned
        .filter((h) => kin.some((id) => h.skills.has(id)))
        .map((h): OriginRoute => ({ kind: 'inherit', individualId: h.id })),
    ];
    return [...new Map(found.map((r) => [routeKey(r), r])).values()];
  };
}

/** 키운 정보 → 흰 인자 스킬마다의 출처 */
export function originFinder(
  src: RaisingSources,
  index: SkillIndex,
): (skillId: string) => FactorOrigin {
  const find = routeFinder(src.supports, src.trainee, src.parents);
  const scenarioSkills = new Set(src.scenario?.skillIds);
  const hints = new Set(src.hintSkillIds);
  return (skillId) => {
    const kin = kinOf(skillId, index);
    const routes = find(kin);
    if (src.scenario && kin.some((id) => scenarioSkills.has(id)))
      routes.push({ kind: 'scenario', scenarioId: src.scenario.id });
    return { routes, hinted: kin.some((id) => hints.has(id)) };
  };
}

/** 이 개체를 부모로 쓸 때 본육성과의 겹침. 약점 스킬은 null(겹침에서 뺀다) */
export function overlapFinder(
  main: MainRunSources,
  index: SkillIndex,
): (skillId: string) => FactorOverlap | null {
  const find = routeFinder(main.supports, main.runner, main.grandparents);
  const runner = main.runner?.skills;
  const innate = new Set(runner?.innate);
  const awakening = new Set(runner?.awakening);
  const known = main.runner !== null && main.supports.length > 0;
  return (skillId) => {
    const self = index.byId(skillId);
    if (!self || isWeakness(self)) return null;
    const kin = kinOf(skillId, index);
    const routes = find(kin);
    // 주자가 하위 단계(○)만 가졌으면 ◎ 인자까지 대신하지 못한다: 그때는 chance로 남는다
    const same = [skillId, ...index.upper(skillId)].filter((id) => kin.includes(id));
    const graded = kin.some((id) => main.gradeOf(id) !== 'none');
    const kind = ((): OverlapKind => {
      if (same.some((id) => innate.has(id))) return 'covered';
      if (same.some((id) => awakening.has(id))) return 'awakening';
      if (routes.length) return 'chance';
      if (!graded) return 'none';
      return known ? 'keep' : 'target';
    })();
    return { kind, routes, useful: graded || kin.some((id) => !!main.required?.has(id)) };
  };
}
