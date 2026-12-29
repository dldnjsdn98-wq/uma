/** 회차 추천의 문장(FAC-11). 비교 화면과 버블이 같은 말을 쓴다 */
import type { RerollPick } from '@uma/domain/factors';
import { rm } from './messages.ts';

export interface RerollPickSummary {
  title: string;
  text: string;
  /** 대안 하나 */
  more: string | null;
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
  switch (pick.kind) {
    case 'none':
      return { title: rm.pick.none, text: WHY[pick.why], more: null, note };
    case 'pick': {
      const other = pick.alternative;
      return {
        title: rm.pick.title(pick.round),
        text: rm.pick.reasons(pick.reasons, pick.versus),
        more: other && rm.pick.alternative(other.round, rm.pick.reasons(other.reasons, null)),
        note,
      };
    }
    case 'close':
      return {
        title: rm.pick.close(pick.rounds),
        text: pick.by === 'score' ? rm.pick.closeScore : rm.pick.closeRequired,
        more: null,
        note,
      };
    case 'unsure':
      return {
        title: rm.pick.leading(pick.rounds),
        text: rm.pick.check(pick.checks),
        more: null,
        note,
      };
  }
}
