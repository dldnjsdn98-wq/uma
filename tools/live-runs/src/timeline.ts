/**
 * 영상의 시각으로 이벤트·스킬이 어느 턴의 행동 앞인지 뒤인지 정한다. 자리 = 2k는 k번째 턴의 행동을 고르기 전, 2k+1은 고른 뒤.
 * 시각을 모르면 고른 뒤로 본다: 고를 때 이미 알았다고 잘못 세지 않는다
 */
import type { EventRow, Run, SkillRow } from './run.ts';

export interface Placed<T> {
  row: T;
  at: number;
}
export interface Timeline {
  events: Placed<EventRow>[];
  skills: Placed<SkillRow>[];
  /** 자리를 정할 수 없어 쓰지 않는 줄 */
  lost: (EventRow | SkillRow)[];
}

type When = Pick<EventRow, 'turn' | 'time'>;

function place({ turns }: Run, { turn, time }: When): number | null {
  const same = turn == null ? -1 : turns.findIndex((t) => t.turn === turn);
  if (same >= 0) {
    const chose = turns[same]!.time;
    return time != null && chose != null && time <= chose ? 2 * same : 2 * same + 1;
  }
  // 턴.csv에 없는 턴(편집됨)이거나 몇 번째인지 모르는 턴
  const next = turns.findIndex((t) =>
    time != null && t.time != null
      ? t.time >= time
      : turn != null && t.turn != null && t.turn > turn,
  );
  if (next >= 0) return 2 * next;
  return time != null || turn != null ? 2 * turns.length : null;
}

const byTime = <T extends When>(a: Placed<T>, b: Placed<T>) =>
  a.at - b.at || (a.row.time ?? Infinity) - (b.row.time ?? Infinity) || 0;

export function timelineOf(run: Run): Timeline {
  const lost: Timeline['lost'] = [];
  const put = <T extends EventRow | SkillRow>(rows: readonly T[]): Placed<T>[] =>
    rows
      .flatMap((row) => {
        const at = place(run, row);
        if (at == null) lost.push(row);
        return at == null ? [] : [{ row, at }];
      })
      .sort(byTime);
  return { events: put(run.events), skills: put(run.skills), lost };
}
