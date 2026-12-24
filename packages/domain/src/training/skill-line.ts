/**
 * 스킬 화면에서 읽은 한 줄(이름·힌트 Lv·비용) → 어느 스킬인지, 확실한지.
 * 이름은 한두 글자 틀리고 ○·◎가 서로 바뀌며 '최대'가 숫자로 읽힌다. 비용은 스킬과 Lv으로 정해지므로 서로 맞춰 본다.
 */
import { hintCost, hintLvsForCost, purchaseLower, STATUS_DISCOUNTS } from '../budget/index.ts';
import type { BudgetSkills } from '../budget/index.ts';
import type { SkillDictionary, SkillEntry } from './catalog.ts';
import type { TrainingEntry } from './session-types.ts';
import { similarity, textKey } from './text.ts';

/** 스킬 이름을 또렷이 읽었다고 보는 비슷함. 아래면 이름만으로는 '확인 필요' */
export const SURE_NAME = 0.85;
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
  /** 이름 대조 점수 */
  score: number;
  /** 똑같이 가까운 다른 이름이 있음(비용으로 가리기 전) */
  ambiguous: boolean;
  /** 이름이나 비용으로 이 스킬 하나로 정해짐 */
  sure: boolean;
  /** 비용으로 바로잡은 Lv(D207). 못 읽었으면 null */
  hintLv: number | null;
  /** 이름이 또렷하고, 읽은 Lv·비용이 이 스킬에만 맞음: 살 수 있는 줄이다(D196) */
  forSale: boolean;
}

/** 끝의 ○·◎를 뗀 이름 */
const plain = (name: string) => name.replace(/[○◎]\s*$/, '').trim();
const isClear = (m: { score: number; ambiguous: boolean }) => !m.ambiguous && m.score >= SURE_NAME;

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
  if (!tiers || read.acquired || cost == null || hintLv == null)
    return m && { ...m, sure: isClear(m), hintLv, forSale: false };

  const fits = (s: SkillEntry) => hintLvsForCost(tiers, s.id, cost).includes(hintLv);
  const only = (list: readonly SkillEntry[]) => {
    const ok = list.filter(fits);
    return ok.length === 1 ? ok[0]! : null;
  };
  // 끝 기호를 놓쳐 이름으로는 못 찾은 줄: ○·◎ 가운데 비용이 맞는 하나
  if (!m) {
    const skill = only(twinsOf(skills, name.replace(/[^\p{L}\p{N}]+$/u, '')));
    return skill && { skill, score: 1, ambiguous: false, sure: true, hintLv, forSale: false };
  }

  const near = (m.near ?? []).filter((c) => c.score >= m.score - RIVAL);
  const twins = twinsOf(skills, plain(m.skill.name));
  // 읽은 이름의 비용이 아니면 ○·◎가 바뀐 것인지, 똑같이 가까운 다른 이름인지 본다(D211)
  const tied = m.ambiguous ? near.filter((c) => c.score === m.score).map((c) => c.skill) : [];
  const chosen = fits(m.skill) ? m.skill : (only(twins) ?? only(tied) ?? m.skill);
  const priced = fits(chosen);
  const twinFits = twins.some((t) => t.id !== chosen.id && fits(t));
  const rival = near.some((c) => plain(c.skill.name) !== plain(chosen.name) && fits(c.skill));
  return {
    skill: chosen,
    score: m.score,
    ambiguous: m.ambiguous,
    // 한 글자 틀린 이름도, 가까운 이름 가운데 비용까지 맞는 것이 이것뿐이면 맞다(D208)
    sure: isClear(m) || (priced && !twinFits && !rival),
    hintLv: priced || !isClear(m) ? hintLv : (lvByCost(tiers, chosen.id, cost, discount) ?? hintLv),
    forSale: isClear(m) && priced && !twinFits,
  };
}

/** 비용으로 정해지는 Lv(D207). 상태 할인을 몰라 여럿이면 null */
function lvByCost(
  tiers: BudgetSkills,
  id: string,
  cost: number,
  discount: number | null,
): number | null {
  const all = hintLvsForCost(tiers, id, cost);
  const lvs =
    all.length > 1 && discount !== null && !purchaseLower(tiers, id).length
      ? all.filter((lv) => hintCost(tiers.byId(id)?.cost, lv, discount) === cost)
      : all;
  return lvs.length === 1 ? lvs[0]! : null;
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
