import type { NormRect, RecognitionEvent, TrainingSkillRow } from '@uma/schema/capture';
import { majorityVote, regionSignature, signatureMaxDiff, type Rect } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import {
  AGREE,
  attempt,
  CHANGED,
  contentKey,
  covered,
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
  /** 같은 자리에 다른 스킬이 들어온 횟수(key를 새로 만든다) */
  changes: number;
  /** 다 읽은 이름 칸의 서명과 그때의 스크롤 위치(제자리에서 바뀐 것을 안다) */
  seen: { sig: Uint8Array; offset: number } | null;
}

const newTrack = (changes = 0): SkillRowTrack => ({
  names: [],
  lvs: [],
  costs: [],
  tries: 0,
  last: '',
  changes,
  seen: null,
});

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

/**
 * 한 줄을 한 번 읽어 표에 더한다. 칸은 첫 줄 자리, dy는 그 줄까지의 세로 거리.
 * 표는 세 칸을 모두 읽은 뒤에 더한다: 이름만 더해지면 힌트 Lv을 못 읽은 채 다 읽은 줄이 된다.
 * 횟수도 그때 센다: 글자 인식 준비가 잠시 실패한 동안 횟수를 다 쓰면 되살아난 뒤에 읽지 않는다(D79)
 */
async function readSkillRow(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  t: SkillRowTrack,
  slots: { name: Rect; lv: Rect | null; cost: Rect | null },
  dy: number,
): Promise<void> {
  const at = (r: Rect): Rect => ({ ...r, y: r.y + dy });
  const name = await readRegion(frame, ctx, at(slots.name));
  const lv = slots.lv && (await readRegion(frame, ctx, at(slots.lv)));
  const c = slots.cost && (await readRegion(frame, ctx, at(slots.cost), { numeric: true }));
  t.tries++;
  if (name.text && name.text.length >= 2) t.names.push(name.text);
  if (lv) {
    // "힌트 Lv3": 끝 숫자 하나(Lv 글자가 숫자로 읽혀도 마지막 자리가 단계)
    const d = lv.text ? /(\d)\D*$/.exec(lv.text) : null;
    t.lvs.push(d ? Math.min(5, Number(d[1])) : lv.text ? null : 0);
  }
  if (c) t.costs.push(toNumber(c.text, 9999));
}

/** 멈춘 화면에서 다 읽은 줄의 이름 칸이 바뀌었는지(스크롤 없이 다른 스킬로 바뀜) */
async function replacedInPlace(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  t: SkillRowTrack,
  name: Rect,
  offset: number,
): Promise<boolean> {
  const sig = regionSignature(await ctx.analyzer.crop(frame.info.id, name, 4096));
  const before = t.seen;
  t.seen = { sig, offset };
  // 스크롤한 뒤에는 칸이 몇 픽셀 어긋날 수 있어 서명을 새로 잡기만 한다
  return (
    !!before && Math.abs(before.offset - offset) < 1 && signatureMaxDiff(sig, before.sig) > CHANGED
  );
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
  /** 이동량을 못 구한 프레임의 목록 서명(다음에도 같으면 멈춘 것) */
  let unsureSig: Uint8Array | null = null;
  /** 이동량을 못 구했을 때: 직전에도 못 구했고 그림이 그대로면 멈춘 화면이다(글자가 적거나 비슷한 줄이 되풀이됨) */
  const stillAnyway = async (frame: AnalyzedFrame, ctx: RecognizerContext, list: Rect) => {
    const sig = regionSignature(await ctx.analyzer.crop(frame.info.id, list, 400));
    const same = !!unsureSig && signatureMaxDiff(sig, unsureSig) <= CHANGED;
    unsureSig = sig;
    return same;
  };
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
      if (frame.kindChanged) {
        lastRows = '';
        unsureSig = null;
      }
      const { scroll } = info;
      const lost =
        !!scroll &&
        !scroll.ok &&
        !(await attempt(ctx, 'skill still', () => stillAnyway(frame, ctx, list)));
      if (scroll?.ok) unsureSig = null;
      if (frame.kindChanged || !scroll || lost) {
        segment++;
        offset = 0;
        rows = new Map();
      } else if (scroll.ok) offset += scroll.dy;
      const step = n1.y - n0.y;
      if (step <= 0) return [];
      const phase = ((offset % step) + step) % step;
      const moving = lost || (!!scroll?.ok && Math.abs(scroll.dy) > step * MOVING);
      const slots = { name: n0, lv: lv0, cost: c0 };
      // 이동량 추정의 1픽셀 안팎 오차로 끝 줄이 들락날락하지 않게
      const slack = step * MOVING;
      const visible: TrainingSkillRow[] = [];
      const out: RecognitionEvent[] = [];
      const show = (e: Extract<RecognitionEvent, { type: 'training-skill-rows' }>) => {
        const s = contentKey(e);
        if (s === lastRows) return;
        lastRows = s;
        ctx.debug?.(
          `UmaCapture rows moving=${e.moving ? 1 : 0} shown=${e.rows.length} sure=${e.rows.filter((r) => r.sure).length}`,
        );
        if (ctx.emit) ctx.emit(e);
        else out.push(e);
      };
      // 움직임은 줄을 읽기(OCR) 전에 알린다: 표시를 바로 지워야 한다
      if (moving) show({ type: 'training-skill-rows', at: frame.at, moving, rows: [] });
      for (let k = -1; k * step < list.height + step; k++) {
        const dy = k * step - phase;
        const top = n0.y + dy;
        const bottom = Math.max(top + n0.height, lv0 ? lv0.y + dy + lv0.height : 0);
        if (top < list.y - slack || bottom > list.y + list.height + slack) continue;
        const index = Math.round((n0.y + dy - n0.y + offset) / step);
        let t = rows.get(index);
        if (!t) {
          t = newTrack();
          rows.set(index, t);
        }
        const before = t;
        const name = { ...n0, y: n0.y + dy };
        // 패널이 덮은 줄은 읽지 않고 앞에서 읽은 것만 쓴다(D85)
        const hidden = [n0, lv0, c0].some((r) => !!r && covered(frame, { ...r, y: r.y + dy }));
        if (
          !hidden &&
          !moving &&
          isSure(majorityVote(t.names, voteKey)) &&
          (await attempt(ctx, `skill row=${index}`, () =>
            replacedInPlace(frame, ctx, before, name, offset),
          ))
        ) {
          t = newTrack(t.changes + 1);
          rows.set(index, t);
        }
        const v = majorityVote(t.names, voteKey);
        if (!hidden && !isSure(v) && t.tries < MAX_TEXT_READS) {
          const track = t;
          // 한 줄의 오류로 앞줄에서 이미 '보냈다'고 적은 사건을 버리지 않는다(D68)
          await attempt(ctx, `skill row=${index}`, () =>
            readSkillRow(frame, ctx, track, slots, dy),
          );
        }
        const nv = majorityVote(t.names, voteKey);
        const key = `k${segment}:${index}${t.changes ? `~${t.changes}` : ''}`;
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
      if (!moving) show({ type: 'training-skill-rows', at: frame.at, moving, rows: visible });
      return out;
    },
  };
}
