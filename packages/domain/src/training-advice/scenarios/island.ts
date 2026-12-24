/**
 * 무인도에 어서오세요: 건설 Pt와 평가회까지 남은 턴을 읽은 그대로 보인다. 못 채우면 무엇을 잃는지와 섬 특훈을 쓰는 때는
 * 근거를 확인하지 못해 말하지 않는다. 근거는 게임 화면이다(docs/reviews/2026-12-24-APK130-실기기-점검.md)
 */
import type { StatName } from '../../training/index.ts';
import type { AdviceRule, TrainingMenuRead } from '../types.ts';

export interface IslandPlan {
  kind: 'island';
  /** 눌러 본 훈련의 건설 Pt와, 그 훈련을 한 뒤 남는 Pt(그래서 훈련마다 다르다). left 0 = 이 훈련으로 채움(오르는 양을 못 읽었어도 안다) */
  gains: { stat: StatName; gain: number | null; left: number | null }[];
  /** 이미 계획을 채움(`계획 달성!`) */
  done: boolean;
  /** 평가회까지 남은 턴. 훈련마다 다르게 읽혔으면 어느 것이 맞는지 몰라 null */
  evalTurns: number | null;
}

export function islandPlan(menus: readonly TrainingMenuRead[]): IslandPlan | null {
  const reads = menus.flatMap((r) => (r.island ? [{ stat: r.selected, ...r.island }] : []));
  const gains = reads.flatMap(({ stat, gain, left }) =>
    gain != null || left === 0 ? [{ stat, gain, left }] : [],
  );
  const turns = new Set(reads.flatMap((r) => r.evalTurns ?? []));
  const evalTurns = turns.size === 1 ? [...turns][0]! : null;
  // 건설 Pt는 훈련을 해야 오르므로 한 턴 안에서는 어느 훈련을 눌러도 같다
  const done = reads.some((r) => r.done);
  return gains.length || done || evalTurns != null
    ? { kind: 'island', gains, done, evalTurns }
    : null;
}

/** 눌러 본 훈련 가운데 가장 많이 오르는 양으로 매 턴 짓는다면 채우는 데 걸리는 턴. 모르면 null */
function turnsToFill({ gains }: IslandPlan): number | null {
  if (gains.some((g) => g.left === 0)) return 1;
  const known = gains.flatMap(({ gain, left }) =>
    gain != null && left != null ? [{ gain, left }] : [],
  );
  if (!known.length) return null;
  const best = Math.max(...known.map((g) => g.gain));
  return best > 0 ? Math.ceil(Math.max(...known.map((g) => g.gain + g.left)) / best) : null;
}

/** 평가회 전에 계획을 채울 여유가 없음. 몇 턴 전부터라는 수는 근거가 없어, 화면의 값으로 걸리는 턴을 세어 견준다 */
export const islandDeadline: AdviceRule = (i) => {
  const plan = i.turn ? islandPlan(i.menus ?? []) : null;
  if (!plan || plan.done || plan.evalTurns == null) return null;
  const need = turnsToFill(plan);
  if (need == null || need < plan.evalTurns) return null;
  const fills = plan.gains.filter((g) => g.left === 0).map((g) => g.stat);
  return { kind: 'island-plan', evalTurns: plan.evalTurns, fills };
};
