/**
 * 스킬 화면에 다녀온 뒤 줄어든 Pt로 무엇을 배웠는지 가린다(D188). 배운 줄이 화면 밖으로 밀리면 '획득 완료'를 읽지 못한다.
 *
 * - 새로 '획득'으로 읽은 스킬의 비용을 뺀 나머지를, 그 화면에서 읽은 줄의 비용으로 맞춰 본다.
 * - 맞는 조합이 하나뿐이고 모르는 줄이 없으면 배운 것이다. 여럿이면 고르게 하고, 없으면 아무것도 하지 않는다.
 * - 유일한지는 개수 제한 없이 모든 조합으로 센다: 셋을 배웠는데 우연히 맞는 한 쌍을 고르지 않는다.
 *
 * 확정 창(배울 스킬 목록)을 읽게 되면 `spent` 기록의 줄을 그 목록으로 바꾸면 된다: 나머지는 그대로다.
 */
import {
  hintCost,
  STATUS_DISCOUNTS,
  autoCost,
  purchaseLower,
  type BudgetSkills,
} from '../budget/index.ts';
import type { SkillDictionary } from './catalog.ts';
import type { HintState, SpentAsk, SpentRow } from './session-types.ts';

/** 고르게 보일 후보의 최대 수. 더 많으면 골라 달라고 하지 않는다 */
const MAX_OPTIONS = 4;

/** 이보다 덜 비슷한 이름은 스스로 정하는 데 쓰지 않는다(스킬 줄의 '확인 필요'와 같은 기준) */
const SURE_NAME = 0.85;

/** `spent` 기록 하나와, 그 뒤에 알게 된 것 */
export interface SpentInput {
  key: string;
  points: number;
  rows: readonly SpentRow[];
  /** 그 뒤에 스킬 화면에서 처음 읽은 상태. 실제로 읽은 것이 짐작을 이긴다 */
  later: (skillId: string) => 'cost' | 'acquired' | null;
  /** 보였는데 이름을 읽지 못한 줄이 있음 */
  unread: boolean;
  /** 사용자가 획득을 직접 정한 것. after = 이 스킬 화면에 들어간 뒤에 정함 */
  manual: (skillId: string) => { acquired: boolean; after: boolean } | null;
}

interface SpentContext {
  skills: SkillDictionary;
  /** 없으면 읽은 비용이 맞는지 확인할 수 없어 스스로 정하지 않는다 */
  tiers?: BudgetSkills | null | undefined;
  hints: ReadonlyMap<string, HintState>;
}

interface Item {
  /** 이름을 못 알아본 줄은 null: 세기에만 쓰고 고르게 하지 않는다 */
  id: string | null;
  cost: number;
}

/** 읽은 비용이 힌트 Lv로 계산한 비용과 맞는지(상태 할인은 모르므로 어느 것이든) */
function plausible(row: SpentRow, id: string, { tiers, hints }: SpentContext): boolean {
  if (!tiers || row.hintLv == null || row.cost == null) return false;
  const lower = purchaseLower(tiers, id);
  const known = lower.map((x) => ({ skillId: x, hintLv: hints.get(x)?.hintLv ?? 0, owned: false }));
  const self = { skillId: id, hintLv: row.hintLv };
  return STATUS_DISCOUNTS.some(
    (d) =>
      hintCost(tiers.byId(id)?.cost, row.hintLv, d) === row.cost ||
      autoCost(self, known, tiers, d) === row.cost,
  );
}

/** 합이 total인 조합. 하나뿐이면 그 조합, 둘 이상이면 'many', 없으면 null */
export function onlySubset<T extends { cost: number }>(
  items: readonly T[],
  total: number,
): T[] | 'many' | null {
  // ways[i][s] = 앞의 i개로 s를 만드는 방법 수(2에서 멈춘다)
  const ways = [new Uint8Array(total + 1)];
  ways[0]![0] = 1;
  for (const { cost } of items) {
    const prev = ways.at(-1)!;
    const next = prev.slice();
    for (let s = cost; s <= total; s++) next[s] = Math.min(2, prev[s]! + prev[s - cost]!);
    ways.push(next);
  }
  const n = ways.at(-1)![total]!;
  if (n !== 1) return n ? 'many' : null;
  const out: T[] = [];
  let s = total;
  for (let i = items.length; i > 0; i--) {
    if (ways[i - 1]![s]) continue;
    out.push(items[i - 1]!);
    s -= items[i - 1]!.cost;
  }
  return out;
}

/** 배운 것으로 볼 스킬(learned) 또는 고르게 할 것(ask). 둘 다 없으면 null */
export function explainSpent(
  e: SpentInput,
  ctx: SpentContext,
): { learned: string[] } | { ask: SpentAsk } | null {
  let unsure = e.unread;
  const unknown: Item[] = [];
  const byId = new Map<string, SpentRow & { sure: boolean }>();
  for (const row of e.rows) {
    const m = ctx.skills.match(row.name);
    if (!m || m.ambiguous) {
      unsure = true;
      if (row.cost) unknown.push({ id: null, cost: row.cost });
      continue;
    }
    if (m.score < SURE_NAME) unsure = true;
    // 같은 스킬을 여러 번 읽었으면(스크롤, 다시 들어옴) 하나로
    const { id } = m.skill;
    const was = byId.get(id);
    byId.set(id, {
      name: row.name,
      cost: row.cost ?? was?.cost ?? null,
      hintLv: row.hintLv ?? was?.hintLv ?? null,
      acquired: row.acquired || !!was?.acquired,
      old: row.old && (was?.old ?? true),
      sure: (row.cost == null || plausible(row, id, ctx)) && (was?.sure ?? true),
    });
  }

  /** 비용에 아래 단계가 들어 있으면 그 단계들(이미 배웠으면 자기 비용만 보인다) */
  const lowerOf = (id: string) => (ctx.tiers ? purchaseLower(ctx.tiers, id) : []);
  const included = (id: string) => {
    const row = byId.get(id)!;
    const base = ctx.tiers?.byId(id)?.cost;
    const alone = STATUS_DISCOUNTS.some((d) => hintCost(base, row.hintLv, d) === row.cost);
    return alone ? [] : lowerOf(id);
  };

  const items: (Item & { id: string })[] = [];
  const bought: string[] = [];
  for (const [id, row] of byId) {
    const manual = e.manual(id);
    const later = e.later(id);
    const seen = row.acquired && !row.old;
    // 뒤에 살 수 있는 줄로 읽혔으면 이번에 배운 것이 아니다
    if (!seen && later === 'cost') continue;
    // 전부터 배웠거나, 배우지 않은 것으로 고친 스킬
    if (!seen && (row.old || (manual && !(manual.acquired && manual.after)))) continue;
    if (seen || manual || later === 'acquired') {
      bought.push(id);
      if (row.cost == null || !row.sure) unsure = true;
      continue;
    }
    if (!row.cost || !row.sure) unsure = true;
    if (row.cost) items.push({ id, cost: row.cost });
  }
  // 상위 단계의 비용에 든 아래 단계는 따로 빼지 않는다
  const covered = new Set(bought.flatMap(included));
  const paid = bought.filter((id) => !covered.has(id));
  const left = e.points - paid.reduce((sum, id) => sum + (byId.get(id)!.cost ?? 0), 0);
  if (left <= 0) return null;
  const open = items.filter((x) => !covered.has(x.id));

  /** 상위 단계와 그 비용에 든 아래 단계를 함께 산 것으로 볼 수 없다 */
  const possible = (ids: readonly string[]) =>
    !ids.some((id) => included(id).some((low) => ids.includes(low)));
  const only = onlySubset<Item>([...open, ...unknown], left);
  if (!only) return null;
  if (only !== 'many') {
    const ids = only.flatMap((x) => x.id ?? []);
    if (!possible(ids)) return null;
    if (!unsure) return { learned: ids };
  }

  const options = open.filter((x) => x.cost === left).map((x) => [x.id]);
  for (const [i, a] of open.entries())
    for (const b of open.slice(i + 1))
      if (a.cost + b.cost === left && possible([a.id, b.id])) options.push([a.id, b.id]);
  // 힌트를 받은 스킬이 하나도 없으면 고쳐질 것이 없다
  const matters = options.some((ids) => ids.some((id) => (ctx.hints.get(id)?.hintLv ?? 0) > 0));
  if (!matters || options.length > MAX_OPTIONS) return null;
  return { ask: { key: e.key, points: left, options } };
}
