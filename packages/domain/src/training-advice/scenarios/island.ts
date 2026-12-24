/**
 * 무인도에 어서오세요: 건설 Pt와 평가회까지 남은 턴을 읽은 그대로 보인다. 평가회 전에 건설을 끝내는 이득과 섬 특훈을
 * 쓰는 때는 근거를 확인하지 못해 권하지 않는다
 */
import type { StatName } from '../../training/index.ts';
import type { TrainingMenuRead } from '../types.ts';

export interface IslandPlan {
  kind: 'island';
  /** 눌러 본 훈련의 건설 Pt */
  gains: { stat: StatName; gain: number }[];
  /** 다음 건설까지 남은 Pt */
  left: number | null;
  /** 평가회까지 남은 턴 */
  evalTurns: number | null;
}

/** 훈련마다 다르게 읽혔으면 어느 것이 맞는지 모른다 */
const agreed = (xs: readonly (number | null)[]): number | null => {
  const seen = new Set(xs.filter((x) => x != null));
  return seen.size === 1 ? [...seen][0]! : null;
};

export function islandPlan(menus: readonly TrainingMenuRead[]): IslandPlan | null {
  const reads = menus.flatMap((r) => (r.island ? [{ stat: r.selected, ...r.island }] : []));
  const gains = reads.flatMap(({ stat, gain }) => (gain != null ? [{ stat, gain }] : []));
  const left = agreed(reads.map((r) => r.left));
  const evalTurns = agreed(reads.map((r) => r.evalTurns));
  return gains.length || left != null || evalTurns != null
    ? { kind: 'island', gains, left, evalTurns }
    : null;
}
