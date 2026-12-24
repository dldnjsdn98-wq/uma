/**
 * 무인도에 어서오세요: 건설 Pt와 평가회까지 남은 턴을 읽은 그대로 보인다. 평가회 전에 건설을 끝내는 이득과 섬 특훈을
 * 쓰는 때는 근거를 확인하지 못해 권하지 않는다
 */
import type { StatName } from '../../training/index.ts';
import type { TrainingMenuRead } from '../types.ts';

export interface IslandPlan {
  kind: 'island';
  /** 눌러 본 훈련의 건설 Pt와, 그 훈련을 한 뒤 다음 건설까지 남는 Pt(그래서 훈련마다 다르다) */
  gains: { stat: StatName; gain: number; left: number | null }[];
  /** 평가회까지 남은 턴. 훈련마다 다르게 읽혔으면 어느 것이 맞는지 몰라 null */
  evalTurns: number | null;
}

export function islandPlan(menus: readonly TrainingMenuRead[]): IslandPlan | null {
  const reads = menus.flatMap((r) => (r.island ? [{ stat: r.selected, ...r.island }] : []));
  const gains = reads.flatMap(({ stat, gain, left }) =>
    gain != null ? [{ stat, gain, left }] : [],
  );
  const turns = new Set(reads.flatMap((r) => r.evalTurns ?? []));
  const evalTurns = turns.size === 1 ? [...turns][0]! : null;
  return gains.length || evalTurns != null ? { kind: 'island', gains, evalTurns } : null;
}
