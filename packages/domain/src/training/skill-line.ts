/**
 * 스킬 화면에서 읽은 한 줄(이름·힌트 Lv·비용) → 어느 스킬인지, 확실한지.
 * 이름은 한두 글자 틀리고 ○·◎가 서로 바뀌며 '최대'가 숫자로 읽힌다. 비용은 스킬과 Lv으로 정해지므로 서로 맞춰 본다.
 */
import { hintCost, hintLvsForCost, purchaseLower, STATUS_DISCOUNTS } from '../budget/index.ts';
import type { BudgetSkills } from '../budget/index.ts';
import { nameStems, type SkillDictionary, type SkillEntry, type SkillMatch } from './catalog.ts';
import type { TrainingEntry } from './session-types.ts';
import { similarity, textKey } from './text.ts';

/** 스킬 이름을 또렷이 읽었다고 보는 비슷함. 아래면 이름만으로는 '확인 필요' */
export const SURE_NAME = 0.85;
/** 힌트 Lv의 최대. 화면에는 '최대'로 나온다 */
const MAX_LV = 5;
/** 가장 가까운 이름과 이만큼 안의 다른 이름은, 비용까지 맞으면 어느 쪽인지 모른다 */
const RIVAL = 0.1;

export interface LineRead {
  name: string;
  hintLv: number | null;
  cost: number | null;
  acquired?: boolean | null;
}

export interface PlacedLine {
  skill: SkillEntry;
  /** 비용을 따라 ○·◎를 바꿨으면, 이름으로 읽은 쪽의 id(D211) */
  instead?: string;
  /** 이름 대조 점수 */
  score: number;
  /** 똑같이 가까운 다른 이름이 있음(비용으로 가리기 전) */
  ambiguous: boolean;
  /** 이름이나 비용으로 이 스킬 하나로 정해짐 */
  sure: boolean;
  /** 최대를 잘못 읽었거나 Lv을 못 읽었으면 비용으로 안 Lv(D207). 모르면 null */
  hintLv: number | null;
  /** 이름이 또렷하고, 읽은 Lv·비용이 이 스킬에만 맞음: 살 수 있는 줄이다(D196) */
  forSale: boolean;
}

/** 끝의 ○·◎를 뗀 이름 */
const plain = (name: string) => name.replace(/[○◎]\s*$/, '').trim();
/** 끝의 ○·◎는 대조할 때 세 글자로 세어진다. 그만큼 비슷함이 부풀므로, 틀린 글자 수를 실제 글자 수로 나눠 다시 본다(D399) */
const MARK_EXTRA = 2;
function isClear(m: Pick<SkillMatch, 'skill' | 'score' | 'ambiguous'>): boolean {
  if (m.ambiguous || m.score < SURE_NAME) return false;
  if (m.score === 1 || !/[○◎]\s*$/.test(m.skill.name)) return true;
  const length = textKey(plain(m.skill.name)).length + 1;
  const wrong = (1 - m.score) * (length + MARK_EXTRA);
  return 1 - wrong / length >= SURE_NAME;
}
/** 끝 기호가 아니라 이름이 다른 스킬과 똑같이 가까운지('선임 직선○' = 선입, 선행). 이름만으로는 고를 수 없다 */
const isTorn = (m: SkillMatch) =>
  m.ambiguous &&
  !!m.near?.some((c) => c.score === m.score && plain(c.skill.name) !== plain(m.skill.name));

/** 끝 기호만 다른 스킬들(○·◎). 이름이 글자까지 맞는 것만 */
function twinsOf(skills: SkillDictionary, name: string): SkillEntry[] {
  return ['○', '◎'].flatMap((mark) => {
    const m = skills.match(`${name}${mark}`);
    return m?.score === 1 && m.skill.name !== name ? [m.skill] : [];
  });
}

/** 스킬 화면의 한 줄을 스킬로. 이름도 비용도 가리키는 것이 없으면 null */
export function placeSkillLine(
  read: LineRead,
  skills: SkillDictionary,
  tiers?: BudgetSkills | null,
  /** 이때의 상태 할인(`statusDiscount`). 모르면 null */
  discount: number | null = null,
): PlacedLine | null {
  const { name, hintLv, cost } = read;
  const m = skills.match(name);
  if (!tiers || read.acquired || cost == null) {
    if (m && isTorn(m)) return null;
    return m && { ...m, sure: isClear(m), hintLv, forSale: false };
  }
  // Lv을 못 읽었으면 비용으로 안다. 이름이 또렷하고 ○·◎ 다른 쪽의 비용일 수 없을 때만
  if (hintLv == null) {
    if (m && isTorn(m)) return null;
    const twin =
      m &&
      twinsOf(skills, plain(m.skill.name)).some(
        (t) => t.id !== m.skill.id && hintLvsForCost(tiers, t.id, cost).length,
      );
    const lvs = m && isClear(m) && !twin ? costLvs(tiers, m.skill.id, cost, discount) : [];
    const lv = lvs.length === 1 ? lvs[0]! : null;
    return m && { ...m, sure: isClear(m), hintLv: lv, forSale: false };
  }

  const fits = (s: SkillEntry) => hintLvsForCost(tiers, s.id, cost).includes(hintLv);
  const only = (list: readonly SkillEntry[]) => {
    const ok = list.filter(fits);
    return ok.length === 1 ? ok[0]! : null;
  };
  // 끝 기호를 놓쳐 이름으로는 못 찾은 줄: ○·◎ 가운데 비용이 맞는 하나
  if (!m) {
    // 기호를 글자로 읽었으면('방향이') 그 글자도 떼고 본다(D335)
    const stems = [name.replace(/[^\p{L}\p{N}]+$/u, ''), ...nameStems(name)];
    const skill = only(stems.map((s) => twinsOf(skills, s)).find((t) => t.length) ?? []);
    return skill && { skill, score: 1, ambiguous: false, sure: true, hintLv, forSale: false };
  }

  const near = (m.near ?? []).filter((c) => c.score >= m.score - RIVAL);
  const twins = /[○◎]$/.test(m.skill.name) ? twinsOf(skills, plain(m.skill.name)) : [];
  // 읽은 이름의 비용이 아니면 ○·◎가 바뀐 것인지, 똑같이 가까운 다른 이름인지 본다(D211)
  const tied = m.ambiguous ? near.filter((c) => c.score === m.score).map((c) => c.skill) : [];
  // '최대'를 다른 숫자로 읽은 ○일 수도 있다(D207)
  const own = isClear(m) && hintLvsForCost(tiers, m.skill.id, cost).includes(MAX_LV);
  const isMax = own && isMaxLv(tiers, m.skill.id, cost, discount);
  const twin = fits(m.skill) || isMax ? null : only(twins);
  const chosen = fits(m.skill) ? m.skill : (twin ?? only(tied) ?? m.skill);
  const priced = fits(chosen);
  // 다른 이름과 똑같이 가까운데 비용도 가려 주지 못했다: 아무 쪽으로도 적지 않는다(D399)
  if (isTorn(m) && !only(tied)) return null;
  const twinFits = twins.some((t) => t.id !== chosen.id && fits(t));
  // 비용을 모르는 스킬은 이 비용일 수도 있다
  const maybe = (s: SkillEntry) => (tiers.byId(s.id)?.cost == null ? true : fits(s));
  const rival = near.some((c) => plain(c.skill.name) !== plain(chosen.name) && maybe(c.skill));
  // ◎의 안쪽 원을 놓쳐 ○로 읽는 일은 흔하다. 반대는 드물어, 비용 한 자리를 잘못 읽은 것일 수 있다
  const doubtful = !!twin && (own || m.skill.name.endsWith('◎'));
  return {
    skill: chosen,
    ...(twin ? { instead: m.skill.id } : {}),
    score: m.score,
    ambiguous: m.ambiguous,
    // 한 글자 틀린 이름도, 가까운 이름 가운데 비용까지 맞는 것이 이것뿐이면 맞다(D208)
    sure: !doubtful && (isClear(m) || (priced && !twinFits && !rival)),
    hintLv: !priced && isMax ? MAX_LV : hintLv,
    // 비용으로 ○·◎를 바꾼 줄은 획득을 풀 만큼 확실하지는 않다
    forSale: isClear(m) && priced && !twin && !twinFits,
  };
}

/**
 * 비용이 최대 Lv의 것인지(D207). '힌트 Lv 최대'의 글자를 숫자로 잘못 읽으면 어떤 숫자든 될 수 있지만 맞는 값은 최대뿐이다.
 * 다른 Lv으로는 고치지 않는다: 비용 한 자리를 잘못 읽은 것일 수 있다. 상태 할인을 몰라 여럿이면 아니라고 본다
 */
function isMaxLv(tiers: BudgetSkills, id: string, cost: number, discount: number | null): boolean {
  const lvs = costLvs(tiers, id, cost, discount);
  return lvs.length === 1 && lvs[0] === MAX_LV;
}

/** 비용이 될 수 있는 Lv들. 상태 할인을 알고 아래 단계가 없으면 그 할인의 것만 */
function costLvs(tiers: BudgetSkills, id: string, cost: number, discount: number | null): number[] {
  const lvs = hintLvsForCost(tiers, id, cost);
  if (discount === null || purchaseLower(tiers, id).length) return lvs;
  return lvs.filter((lv) => hintCost(tiers.byId(id)?.cost, lv, discount) === cost);
}

type SkillSeen = Extract<TrainingEntry, { kind: 'skill-seen' }>;

/** 같은 스킬 화면으로 보는 간격(ms) */
const SAME_SCREEN_MS = 120_000;
/** 상태 할인을 안다고 볼 스킬 수: 한 줄을 잘못 읽은 것으로 정하지 않는다 */
const DISCOUNT_ROWS = 2;

/**
 * 함께 읽은 다른 줄로 상태 할인(수완가 등)을 안다. 아래 단계가 없는 스킬의 이름·Lv·비용이 모두 또렷하면 할인은 하나로
 * 정해진다. 두 스킬 이상이 같은 값을 가리키고 다른 값이 없을 때만 돌려준다
 */
export function statusDiscounts(
  log: readonly TrainingEntry[],
  skills: SkillDictionary | null | undefined,
  tiers: BudgetSkills | null | undefined,
): (at: number) => number | null {
  if (!skills || !tiers) return () => null;
  const rows = log.flatMap((e) => {
    if (e.kind !== 'skill-seen' || !e.name || e.cost == null || e.hintLv == null) return [];
    const { cost, hintLv } = e as SkillSeen & { cost: number; hintLv: number };
    const m = skills.match(e.name);
    if (m?.score !== 1 || purchaseLower(tiers, m.skill.id).length) return [];
    const base = tiers.byId(m.skill.id)?.cost;
    const found = STATUS_DISCOUNTS.filter((d) => hintCost(base, hintLv, d) === cost);
    return found.length === 1 ? [{ id: m.skill.id, at: e.at, discount: found[0]! }] : [];
  });
  return (at) => {
    const now = rows.filter((r) => Math.abs(r.at - at) <= SAME_SCREEN_MS);
    const values = new Set(now.map((r) => r.discount));
    const ids = new Set(now.map((r) => r.id));
    return values.size === 1 && ids.size >= DISCOUNT_ROWS ? [...values][0]! : null;
  };
}

/** 이름판 글자에서 뒤에 붙은 "+1"·"Lv 2" */
const PLATE_TAIL = /\s*(?:힌트\s*)?(?:L[vV]\.?\s*(?:U\s*P|\d)?|[+＋]\s*\d)\s*$/;

/**
 * 결과 창의 스킬 이름판을 선택지로 읽은 것인지(D209): 읽은 글자가 모두 스킬 이름이다. 자료의 선택지 문구 가운데
 * 스킬 이름과 같은 것은 둘뿐이고, 한 이벤트의 선택지가 모두 그런 것은 없다
 */
export function areSkillPlates(
  read: readonly string[],
  skills: SkillDictionary | null | undefined,
): boolean {
  if (!skills || !read.length) return false;
  return read.every((text) => {
    const name = text.replace(PLATE_TAIL, '');
    const m = skills.match(name) ?? twinsOf(skills, name.trim())[0];
    if (!m) return false;
    const found = 'skill' in m ? m.skill : m;
    // 긴 문장에 스킬 이름이 들어 있기만 한 것은 이름판이 아니다
    return (
      similarity(textKey(plain(name)), textKey(plain(found.name))) >= 0.7 &&
      Math.abs(textKey(plain(name)).length - textKey(plain(found.name)).length) <= 2
    );
  });
}
