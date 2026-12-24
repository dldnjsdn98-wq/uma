/**
 * 스킬 화면에 다녀온 일을 지켜본다(D188): 들어가기 전의 Pt와 그 사이에 읽은 줄을 들고 있다가, 같은 턴의 육성 화면에서 Pt가
 * 줄었으면 `spent` 기록을 만든다. 무엇을 배웠는지는 여기서 정하지 않는다(domain/training의 `explainSpent`).
 */
import type { ScreenKind, TrainingRecognitionEvent } from '@uma/schema/capture';
import type { SpentRow, TrainingEntryBody } from '@uma/domain/training';

type SkillEvent = Extract<TrainingRecognitionEvent, { type: 'training-skill' }>;
type Spent = Extract<TrainingEntryBody, { kind: 'spent' }>;

export interface PtNow {
  turn: number;
  skillPt: number;
}

export interface SkillVisit {
  /** 화면이 바뀜. now = 지금 기록의 턴과 확인된 Pt(모르면 null) */
  screen(kind: ScreenKind | null, now: PtNow | null): void;
  /** 스킬 줄을 읽음. learned = 이 줄을 읽기 전에 이미 배운 것으로 알던 스킬인지 */
  row(e: SkillEvent, learned: boolean): void;
  /** 육성 화면의 확인된 Pt. 줄었으면 남길 기록 */
  hud(now: PtNow): Spent | null;
  reset(): void;
}

export function createSkillVisit(): SkillVisit {
  let start: PtNow | null = null;
  let inside = false;
  /** 스킬 화면을 벗어난 적이 있는지. 확정 창을 거치지 않았으면 그때까지 '획득'인 줄은 전부터 배운 것이다 */
  let left = false;
  const rows = new Map<string, SpentRow>();
  const reset = () => {
    start = null;
    left = false;
    rows.clear();
  };
  return {
    screen(kind, now) {
      const enter = kind === 'training-skills';
      if (inside && !enter) left = true;
      if (enter && !inside && !start) {
        reset();
        start = now;
      }
      inside = enter;
    },
    row(e, learned) {
      if (!start || !e.name) return;
      const was = rows.get(e.key);
      rows.set(e.key, {
        name: e.name,
        // '획득 완료'로 바뀌면 비용이 사라진다: 앞에서 읽은 것을 둔다
        cost: e.cost ?? was?.cost ?? null,
        hintLv: e.hintLv ?? was?.hintLv ?? null,
        acquired: !!e.acquired,
        old: was ? was.old : !!e.acquired && (!left || learned),
      });
    },
    hud(now) {
      if (!start) return null;
      if (now.turn !== start.turn) {
        reset();
        return null;
      }
      const points = start.skillPt - now.skillPt;
      if (points <= 0) return null;
      const body: Spent = { kind: 'spent', turn: now.turn, points, rows: [...rows.values()] };
      reset();
      return body.rows.length ? body : null;
    },
    reset: () => {
      reset();
      inside = false;
    },
  };
}
