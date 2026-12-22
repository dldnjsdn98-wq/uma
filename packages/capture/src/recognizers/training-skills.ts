import type { RecognitionEvent } from '@uma/schema/capture';
import { majorityVote, type Rect } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import {
  AGREE,
  contentKey,
  MAX_TEXT_READS,
  readRegion,
  region,
  toNumber,
  voteKey,
} from './training-region.ts';

interface SkillRowTrack {
  names: string[];
  lvs: (number | null)[];
  costs: (number | null)[];
  tries: number;
  last: string;
}

/** 한 줄을 한 번 읽어 표에 더한다. 칸은 첫 줄 자리, dy는 그 줄까지의 세로 거리 */
async function readSkillRow(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  t: SkillRowTrack,
  slots: { name: Rect; lv: Rect | null; cost: Rect | null },
  dy: number,
): Promise<void> {
  const at = (r: Rect): Rect => ({ ...r, y: r.y + dy });
  t.tries++;
  const name = await readRegion(frame, ctx, at(slots.name));
  if (name.text && name.text.length >= 2) t.names.push(name.text);
  if (slots.lv) {
    const lv = await readRegion(frame, ctx, at(slots.lv));
    // "힌트 Lv3": 끝 숫자 하나(Lv 글자가 숫자로 읽혀도 마지막 자리가 단계)
    const d = lv.text ? /(\d)\D*$/.exec(lv.text) : null;
    t.lvs.push(d ? Math.min(5, Number(d[1])) : lv.text ? null : 0);
  }
  if (slots.cost) {
    const c = await readRegion(frame, ctx, at(slots.cost), { numeric: true });
    t.costs.push(toNumber(c.text, 9999));
  }
}

/**
 * 육성 중 스킬 화면(TRN-03): 줄마다 이름·힌트 Lv·필요 Pt. 스크롤 추적으로 같은 줄을 알아본다.
 * 줄 위치는 프로필 regions의 'row0.name'·'row0.lv'·'row0.cost'와 다음 줄 'row1.name'(간격)으로 정한다.
 */
export function trainingSkillsRecognizer(): ScreenRecognizer {
  let segment = 0;
  let offset = 0;
  let rows = new Map<number, SkillRowTrack>();
  return {
    id: 'training:skills',
    kinds: ['training-skills'],
    async recognize(frame, ctx) {
      const { info } = frame;
      const list = info.list;
      const n0 = region(frame, 'row0.name');
      const n1 = region(frame, 'row1.name');
      const lv0 = region(frame, 'row0.lv');
      const c0 = region(frame, 'row0.cost');
      if (!list || !n0 || !n1) return [];
      if (frame.kindChanged || !info.scroll || !info.scroll.ok) {
        segment++;
        offset = 0;
        rows = new Map();
      } else offset += info.scroll.dy;
      const step = n1.y - n0.y;
      if (step <= 0) return [];
      const phase = ((offset % step) + step) % step;
      const out: RecognitionEvent[] = [];
      for (let k = -1; k * step < list.height + step; k++) {
        const dy = k * step - phase;
        const top = n0.y + dy;
        const bottom = Math.max(top + n0.height, lv0 ? lv0.y + dy + lv0.height : 0);
        if (top < list.y || bottom > list.y + list.height) continue;
        const index = Math.round((n0.y + dy - n0.y + offset) / step);
        let t = rows.get(index);
        if (!t) {
          t = { names: [], lvs: [], costs: [], tries: 0, last: '' };
          rows.set(index, t);
        }
        const v = majorityVote(t.names, voteKey);
        if ((v.votes < AGREE || v.conflict) && t.tries < MAX_TEXT_READS) {
          await readSkillRow(frame, ctx, t, { name: n0, lv: lv0, cost: c0 }, dy);
        }
        const nv = majorityVote(t.names, voteKey);
        if (!nv.value) continue;
        const e: RecognitionEvent = {
          type: 'training-skill',
          at: frame.at,
          key: `k${segment}:${index}`,
          name: nv.value,
          hintLv: majorityVote(t.lvs).value,
          cost: majorityVote(t.costs).value,
          raw: nv.tally.map((x) => x.value),
        };
        const s = contentKey(e);
        if (s === t.last) continue;
        t.last = s;
        ctx.debug?.(
          `UmaCapture skill key=${e.key} name_len=${nv.value.length} votes=${nv.votes}/${nv.total} lv=${e.hintLv ?? 'n'} sp=${e.cost ?? 'n'}`,
        );
        out.push(e);
      }
      return out;
    },
  };
}
