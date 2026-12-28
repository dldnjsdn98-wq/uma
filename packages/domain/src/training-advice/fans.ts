/**
 * 지금의 총 팬 수(T25 1단계). 화면에 총 팬 수는 없고 목표 칸에 `앞으로 n명`만 나온다. 그래서 정확히 아는 것과 '적어도 그만큼'을 나눈다.
 * 팬 수는 줄지 않으므로 앞 턴에 안 값은 '적어도'로 남는다. 1착을 했다고 가정해 더하지 않는다
 */
import type { Race } from '@uma/schema/data';
import type { HudGoal } from '@uma/schema/capture';
import { findRace } from '../training/index.ts';
import type { AdviceInput } from './types.ts';

export interface KnownFans {
  fans: number;
  /** false면 적어도 fans명 */
  exact: boolean;
}

/** "팬을 5000명 모은다" → 5000. 다른 목표이거나 숫자를 못 읽었으면 null */
export function goalFans(text: string | null | undefined): number | null {
  const m = /^팬을?([\d,.]+)명/.exec((text ?? '').normalize('NFKC').replace(/\s+/g, ''));
  const n = m ? Number(m[1]!.replace(/[,.]/g, '')) : NaN;
  // 육성마의 팬 수 목표는 모두 1,000의 배수다: 아니면 숫자를 잘못 읽었다
  return n > 0 && n % 1000 === 0 ? n : null;
}

/** 그 턴의 목표 칸에서 아는 것 */
function fromGoal(i: AdviceInput, goal: HudGoal, turn: number, left: number | null) {
  const own = left == null ? undefined : i.fanGoals?.find((g) => g.turn === turn + left)?.fans;
  const read = goalFans(goal.text);
  // 육성마의 팬 수 목표와 다르게 읽혔으면 어느 것이 맞는지 모른다. 글자를 못 읽었으면 육성마의 목표를 쓴다
  if (read != null && own != null && read !== own) return null;
  const target = read ?? (goal.text == null ? own : null) ?? null;
  if (target != null) {
    if (goal.status === 'done') return { fans: target, exact: false };
    // 모자란 수가 목표보다 크면 어느 하나를 잘못 읽은 것이다
    return goal.status === 'short' && goal.fansLeft != null && goal.fansLeft <= target
      ? { fans: target - goal.fansLeft, exact: true }
      : null;
  }
  // `출전 조건 달성!`: 목표 레이스에 필요한 팬 수는 채웠다
  if (goal.status !== 'entry' || !goal.text) return null;
  const race = findRace(i.races ?? [], goal.text.replace(/에서.*$/, ''), turn + (left ?? 0));
  return race?.fansNeeded == null ? null : { fans: race.fansNeeded, exact: false };
}

/** 이번 턴의 팬 수. 아무것도 모르면 null */
export function knownFans(i: AdviceInput): KnownFans | null {
  const now = i.turn;
  if (!now || now.turn <= 0) return null;
  const before = [
    ...i.state.turns
      .filter((t) => t.turn > 0 && t.turn < now.turn && t.goal)
      .map((t) => fromGoal(i, t.goal!, t.turn, t.turnsLeft)?.fans ?? 0),
    // 육성마의 팬 수 목표를 못 채우면 육성이 끝난다: 그 턴을 지났으면 채운 것이다
    ...(i.fanGoals ?? []).filter((g) => g.turn < now.turn).map((g) => g.fans),
  ];
  const least = Math.max(0, ...before);
  const read = now.goal ? fromGoal(i, now.goal, now.turn, now.turnsLeft) : null;
  // 앞에서 안 것보다 적으면 어느 하나를 잘못 읽었다: 어느 것도 믿지 않는다
  if (read?.exact) return read.fans >= least ? read : null;
  const fans = Math.max(least, read?.fans ?? 0);
  return fans > 0 ? { fans, exact: false } : null;
}

/** enough = 넉넉한 것이 확실, short = 모자란 것이 확실, unknown = 필요한 팬 수는 아는데 지금 팬 수를 모름, null = 필요한 팬 수를 모름 */
export function fansFor(
  { fansNeeded }: Pick<Race, 'fansNeeded'>,
  known: KnownFans | null,
): 'enough' | 'short' | 'unknown' | null {
  if (fansNeeded == null) return null;
  if ((known?.fans ?? 0) >= fansNeeded) return 'enough';
  return known?.exact ? 'short' : 'unknown';
}
