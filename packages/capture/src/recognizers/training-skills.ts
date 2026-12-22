import type { NormRect, RecognitionEvent, TrainingSkillRow } from '@uma/schema/capture';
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

/** 줄 간격의 이 비율보다 많이 움직이면 스크롤 중(멈춘 화면의 이동량 추정 오차는 그보다 작다) */
const MOVING = 0.02;

const isSure = (v: { votes: number; conflict: boolean }) => v.votes >= AGREE && !v.conflict;

/**
 * 줄 상자: 가로는 목록 전체, 세로는 글자 묶음(이름~힌트 Lv·필요 Pt)을 가운데 둔 줄 간격만큼. 목록 밖은 자른다.
 * 프레임 전체 기준으로 정규화하고 소수 셋째 자리로 맞춘다(추정 오차로 같은 자리를 다시 알리지 않게)
 */
function rowRect(
  frame: AnalyzedFrame,
  slots: { name: Rect; lv: Rect | null; cost: Rect | null },
  list: Rect,
  step: number,
  dy: number,
): NormRect {
  const texts = [slots.name, slots.lv, slots.cost].filter((r): r is Rect => !!r);
  const top = Math.min(...texts.map((r) => r.y));
  const bottom = Math.max(...texts.map((r) => r.y + r.height));
  const y0 = (top + bottom - step) / 2 + dy;
  const y1 = Math.max(list.y, y0);
  const y2 = Math.min(list.y + list.height, y0 + step);
  const { width, height } = frame.info;
  const n = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
  return [n(list.x / width), n(y1 / height), n(list.width / width), n((y2 - y1) / height)];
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
 * 지금 보이는 줄의 자리는 `training-skill-rows`로 따로 낸다(TRN-12).
 * 줄 위치는 프로필 regions의 'row0.name'·'row0.lv'·'row0.cost'와 다음 줄 'row1.name'(간격)으로 정한다.
 */
export function trainingSkillsRecognizer(): ScreenRecognizer {
  let segment = 0;
  let offset = 0;
  let rows = new Map<number, SkillRowTrack>();
  let lastRows = '';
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
      if (frame.kindChanged) lastRows = '';
      if (frame.kindChanged || !info.scroll || !info.scroll.ok) {
        segment++;
        offset = 0;
        rows = new Map();
      } else offset += info.scroll.dy;
      const step = n1.y - n0.y;
      if (step <= 0) return [];
      const phase = ((offset % step) + step) % step;
      const moving = !!info.scroll && (!info.scroll.ok || Math.abs(info.scroll.dy) > step * MOVING);
      const slots = { name: n0, lv: lv0, cost: c0 };
      const visible: TrainingSkillRow[] = [];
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
        if (!isSure(v) && t.tries < MAX_TEXT_READS) {
          await readSkillRow(frame, ctx, t, slots, dy);
        }
        const nv = majorityVote(t.names, voteKey);
        const key = `k${segment}:${index}`;
        visible.push({
          key,
          rect: rowRect(frame, slots, list, step, dy),
          name: nv.value,
          sure: isSure(nv),
        });
        if (!nv.value) continue;
        const e: RecognitionEvent = {
          type: 'training-skill',
          at: frame.at,
          key,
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
      const shown: RecognitionEvent = {
        type: 'training-skill-rows',
        at: frame.at,
        moving,
        rows: moving ? [] : visible,
      };
      const s = contentKey(shown);
      if (s !== lastRows) {
        lastRows = s;
        ctx.debug?.(
          `UmaCapture rows moving=${moving ? 1 : 0} shown=${shown.rows.length} sure=${shown.rows.filter((r) => r.sure).length}`,
        );
        out.push(shown);
      }
      return out;
    },
  };
}
