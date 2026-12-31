/** 회차 추천의 문장(FAC-11). 비교 화면과 버블이 같은 말을 쓴다 */
import type { RerollPick } from '@uma/domain/factors';
import { rm } from './messages.ts';

export interface RerollPickSummary {
  /** 진단 기록용. 화면에는 쓰지 않는다. none = 아직 견줄 수 없음(text가 할 일을 알린다) */
  kind: RerollPick['kind'];
  title: string;
  text: string;
  /** 대안 하나 */
  more: string | null;
  /** 유효 스킬이 가장 많은데 추천도 대안도 아닌 회차의 까닭. 버블에는 자리가 없어 비교 화면에만 보인다 */
  passed: string | null;
  /** 덜 읽어 뺀 회차 */
  note: string | null;
}

const WHY = {
  'one-round': rm.pick.oneRound,
  incomplete: rm.pick.incomplete,
  'no-basis': rm.pick.noBasis,
};

export function pickText(pick: RerollPick): RerollPickSummary {
  const note = pick.skipped.length ? rm.pick.skipped(pick.skipped) : null;
  const { kind } = pick;
  switch (pick.kind) {
    case 'none':
      return { kind, title: rm.pick.none, text: WHY[pick.why], more: null, passed: null, note };
    case 'pick': {
      const { alternative: other, passed } = pick;
      const most = passed && rm.pick.mostSkills(passed);
      const same = other !== null && other.round === passed?.round;
      return {
        kind,
        title: rm.pick.title(pick.round),
        text: rm.pick.reasons(pick.reasons, pick.versus),
        more:
          other &&
          rm.pick.alternative(
            other.round,
            // 견준 회차가 그 회차면 왜 추천이 아닌지는 이미 말했다
            same && most && pick.versus !== other.round
              ? most
              : rm.pick.reasons(other.reasons, null),
          ),
        passed: passed && most && !same ? rm.pick.passed(passed.round, most) : null,
        note,
      };
    }
    case 'close':
      return {
        kind,
        title: rm.pick.close(pick.rounds),
        text: pick.by === 'score' ? rm.pick.closeScore : rm.pick.closeRequired,
        more: null,
        passed: null,
        note,
      };
    case 'unsure':
      return {
        kind,
        title: rm.pick.leading(pick.rounds),
        text: rm.pick.check(pick.checks),
        more: null,
        passed: null,
        note,
      };
  }
}
