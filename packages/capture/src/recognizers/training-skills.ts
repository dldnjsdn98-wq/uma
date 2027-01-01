import type { NormRect, RecognitionEvent, TrainingSkillRow } from '@uma/schema/capture';
import {
  colorDistance,
  majorityVote,
  readSkillPt,
  regionSignature,
  signatureMaxDiff,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { similarity } from './support-name.ts';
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

/**
 * Pt 칸의 '획득 완료' 표시. 'picked' = 고르기만 한 줄: 표시 옆에 아직 − 단추가 있고 [취소]·[리셋]으로 풀린다(D196).
 * 'learned' = 정말 배운 줄: 단추와 말풍선이 없다. 'covered' = 단추 자리가 덮여 둘 중 무엇인지 모른다
 */
type SkillMark = 'none' | 'picked' | 'learned' | 'covered';

/** 고른 표시를 본 줄: key → 이름과, 지금도 화면에 보이는지. 스크롤로 벗어난 줄은 그사이 풀렸을 수 있다 */
export type PickedRows = Map<string, { name: string; shown: boolean }>;

interface SkillRowTrack {
  names: string[];
  lvs: (number | null)[];
  costs: (number | null)[];
  /** 마지막으로 본 표시 */
  mark: SkillMark;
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
  mark: 'none',
  tries: 0,
  last: '',
  changes,
  seen: null,
});

/** 줄 간격의 이 비율보다 많이 움직이면 스크롤 중(멈춘 화면의 이동량 추정 오차는 그보다 작다) */
const MOVING = 0.02;

/** 줄 카드 오른쪽 안쪽 세로 띠(카드 폭 비율): 글자가 없고, 줄 사이에서는 흰 바탕이 보인다 */
const EDGE = [0.975, 0.02] as const;
/** 줄 사이 흰 바탕의 최소 밝기(채널별). 카드는 은색·금색·보라 모두 이보다 어두운 채널이 있다 */
const GAP_MIN = 235;
/** '획득 완료' 표시(분홍 알약)가 Pt 칸을 채우는 최소 비율 */
const BADGE_MIN = 0.25;

/**
 * 줄 카드의 윗변이 첫 줄 자리(card)에서 얼마나 밀렸는지(0 ~ 줄 간격)를 그림에서 잰다. 목록 중간에서 화면에 들어오거나
 * 빠른 스크롤로 이동량을 놓쳐도 줄 자리를 안다. 경계가 안 보이면 null, 줄 간격이 프로필과 다르면 'mismatch'.
 * certain = 경계가 둘 이상 보여 줄 간격까지 맞은 것
 */
async function rowPhase(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  card: Rect,
  list: Rect,
  step: number,
): Promise<{ phase: number; certain: boolean } | 'mismatch' | null> {
  const strip: Rect = {
    x: Math.round(card.x + card.width * EDGE[0]),
    y: list.y,
    width: Math.max(2, Math.round(card.width * EDGE[1])),
    height: list.height,
  };
  if (covered(frame, strip, 0)) return null;
  const { data, width, height } = await ctx.analyzer.crop(frame.info.id, strip, 4096);
  const k = strip.height / height;
  const isGap = (y: number) => {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let x = 0; x < width; x++) sum += data[(y * width + x) * 4 + c]!;
      if (sum < GAP_MIN * width) return false;
    }
    return true;
  };
  // 위아래가 모두 보이는 틈의 가운데로 잰다: 줄 둘레에 그린 우리 테두리(TRN-12)가 덜 지워져 틈이 좁아져도 가운데는 그대로다
  const gap = step - card.height;
  const tops: number[] = [];
  let from = -1;
  for (let y = 1; y < height; y++) {
    if (isGap(y)) {
      if (from < 0 && !isGap(y - 1)) from = y;
      continue;
    }
    const size = (y - from) * k;
    if (from >= 0 && size >= gap * 0.3 && size <= gap * 1.5)
      tops.push(list.y + ((from + y) / 2) * k + gap / 2);
    from = -1;
  }
  if (!tops.length) return null;
  const wrap = (v: number) => v - Math.round(v / step) * step;
  const base = tops[0]!;
  const off = tops.map((t) => wrap(t - base));
  if (off.some((v) => Math.abs(v) > step * MOVING * 2)) return 'mismatch';
  const top = base + off.reduce((a, b) => a + b, 0) / off.length;
  return { phase: (((card.y - top) % step) + step) % step, certain: tops.length > 1 };
}

/** 첫 줄의 칸 자리와 줄 간격 */
interface RowLayout {
  name: Rect;
  lv: Rect | null;
  cost: Rect | null;
  card: Rect | null;
  step: number;
}

/**
 * 프로필에 있는 줄 모양들: 보통(row0·row1)과 게임의 '설명 생략'을 켠 짧은 줄(short0·short1, D190). 둘 다 같은 화면에서
 * 켜고 끌 수 있다
 */
function rowLayouts(frame: AnalyzedFrame): RowLayout[] {
  return ['row', 'short'].flatMap((kind) => {
    const at = (slot: string) => region(frame, `${kind}${slot}`);
    const [name, next] = [at('0.name'), at('1.name')];
    if (!name || !next || next.y <= name.y) return [];
    return [
      { name, lv: at('0.lv'), cost: at('0.cost'), card: at('0.card'), step: next.y - name.y },
    ];
  });
}

/** 지금 화면의 줄 모양과 밀린 정도. 줄 간격이 또렷이 맞는 것을 고르고, 모르면 앞 프레임의 모양(current)을 그대로 쓴다 */
async function findRows(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  list: Rect,
  layouts: readonly RowLayout[],
  current: number,
): Promise<{ kind: number; phase: number | 'mismatch' | null }> {
  const order = [current, ...layouts.keys()].filter((k, i, all) => all.indexOf(k) === i);
  let kept: number | 'mismatch' | null = null;
  for (const kind of order) {
    const { card, step } = layouts[kind]!;
    if (!card) continue;
    const m = await rowPhase(frame, ctx, card, list, step);
    if (m && m !== 'mismatch' && m.certain) return { kind, phase: m.phase };
    if (kind === current) kept = m && m !== 'mismatch' ? m.phase : m;
  }
  return { kind: current, phase: kept };
}

/** − 단추의 가운데(Pt 칸 왼쪽 끝에서 칸 폭 대비)와 보는 폭. 단추가 없으면 카드 바탕이라 밝기가 고르다 */
const MINUS = { x: -0.52, size: 0.4, spread: 40 };

/** Pt 칸에 '획득 완료' 표시(분홍 알약)가 있는지, 고르기만 한 것인지 */
async function readMark(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  rect: Rect,
): Promise<SkillMark> {
  const { data, width, height } = await ctx.analyzer.crop(frame.info.id, rect, 4096);
  let n = 0;
  for (let i = 0; i < width * height * 4; i += 4)
    if (colorDistance([data[i]!, data[i + 1]!, data[i + 2]!], [255, 52, 116]) <= 40) n++;
  if (n < width * height * BADGE_MIN) return 'none';
  const size = rect.width * MINUS.size;
  const minus: Rect = {
    x: rect.x + rect.width * MINUS.x - size / 2,
    y: rect.y + rect.height / 2 - size / 2,
    width: size,
    height: size,
  };
  // 우리 창이 단추 자리를 덮었으면 배운 것으로 굳히지 않는다
  if (covered(frame, minus)) return 'covered';
  const sig = regionSignature(await ctx.analyzer.crop(frame.info.id, minus, 4096), 6, 6);
  return Math.max(...sig) - Math.min(...sig) >= MINUS.spread ? 'picked' : 'learned';
}

/** 'pt' 칸에서 숫자의 높이(칸 높이 대비)와 맨 끝 숫자의 오른쪽 끝(칸 폭 대비). 태블릿 실측 */
const PT = { height: 0.53, right: 0.8 };

/**
 * 위쪽의 '현재 스킬 Pt'(B13). 조금이라도 덮였거나 또렷하지 않으면 undefined. 앞에서 읽은 값을 이어 쓰지 않는다: 덮인 동안 스킬을
 * 고르면 값이 달라진다. 화면 하나로 정하고, 두 번 같게 읽기를 기다리지 않는다(멈춘 화면은 2초에 한 장이다)
 */
async function readPt(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<number | undefined> {
  const rect = region(frame, 'pt');
  if (!rect || covered(frame, rect, 0)) return undefined;
  const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
  return readSkillPt(img, img.height * PT.height, img.width * PT.right) ?? undefined;
}

const isSure = (v: { votes: number; conflict: boolean }) => v.votes >= AGREE && !v.conflict;

/**
 * 줄 상자: 프로필에 카드 자리(row0.card)가 있으면 그 카드. 없으면 가로는 목록 전체, 세로는 글자 묶음(이름~힌트 Lv·
 * 필요 Pt)을 가운데 둔 줄 간격만큼. 목록 밖은 자른다.
 * 프레임 전체 기준으로 정규화하고 소수 셋째 자리로 맞춘다(추정 오차로 같은 자리를 다시 알리지 않게)
 */
function rowRect(
  frame: AnalyzedFrame,
  slots: { name: Rect; lv: Rect | null; cost: Rect | null },
  card: Rect | null,
  list: Rect,
  step: number,
  dy: number,
): NormRect {
  const texts = [slots.name, slots.lv, slots.cost].filter((r): r is Rect => !!r);
  const top = Math.min(...texts.map((r) => r.y));
  const bottom = Math.max(...texts.map((r) => r.y + r.height));
  const box = card ?? { ...list, y: (top + bottom - step) / 2, height: step };
  const y0 = box.y + dy;
  const y1 = Math.max(list.y, y0);
  const y2 = Math.min(list.y + list.height, y0 + box.height);
  const { width, height } = frame.info;
  const n = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
  return [n(box.x / width), n(y1 / height), n(box.width / width), n((y2 - y1) / height)];
}

/**
 * "힌트 Lv 3"의 단계. 표시가 없으면 0, 모르면 null. Lv은 숫자로도 읽히므로 맨 끝의 숫자만 본다. 다섯째 단계는 숫자가 아니라
 * '최대'다: 한 글자가 숫자로 읽혀도('1대') 그 숫자를 단계로 보지 않는다(D207)
 */
export function hintLvOf(text: string | null): number | null {
  if (!text) return 0;
  const s = voteKey(text);
  if (/최|대$/.test(s)) return 5;
  const d = /([1-5])$/.exec(s);
  return d ? Number(d[1]) : null;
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
  const name = await readRegion(frame, ctx, at(slots.name), { latin: true });
  const mark = slots.cost ? await readMark(frame, ctx, at(slots.cost)) : 'none';
  // 고르기만 한 줄은 힌트 Lv이 보이고 Pt 자리에는 표시가 있다
  const lv = mark !== 'learned' && slots.lv && (await readRegion(frame, ctx, at(slots.lv)));
  const c =
    mark === 'none' &&
    slots.cost &&
    (await readRegion(frame, ctx, at(slots.cost), { numeric: true }));
  t.tries++;
  t.mark = mark;
  if (name.text && name.text.length >= 2) t.names.push(name.text);
  if (lv) {
    t.lvs.push(hintLvOf(lv.text));
  }
  if (c) t.costs.push(toNumber(c.text, 9999));
}

/**
 * 카드 경계로 줄 자리를 맞춘 화면에서 스크롤한 뒤 같은 줄인지 보는 서명 기준.
 * 태블릿 실측: 같은 줄은 1px 어긋나도 36 이하, 다른 스킬은 67 이상
 */
const SCROLLED_CHANGED = 50;

/** 우리 테두리의 '필수' 표가 놓이는 자리는 카드 폭의 이만큼부터(네이티브 OutlineShape의 0.62). 이름 칸의 끝과 겹친다 */
const TAG_FROM = 0.615;
/** 이름이 이만큼 닮고 Pt도 같으면 같은 스킬(글자를 조금 잘못 읽음) */
const SAME_NAME = 0.6;

/** 이름 칸에서 우리 '필수' 표가 놓이는 자리를 뺀다: 켜지고 꺼지는 표를 스킬이 바뀐 것으로 보지 않게(D133) */
const withoutTag = (name: Rect, card: Rect | null): Rect =>
  card ? { ...name, width: Math.min(name.width, card.x + card.width * TAG_FROM - name.x) } : name;

/**
 * 다 읽은 줄이 다른 스킬로 바뀌었는지: 스크롤 없이 바뀌었거나, 이동량을 잘못 재어 다른 줄을 이 줄로 알았거나
 * (aligned = 카드 경계로 줄 자리를 맞췄을 때만 본다). 그림이 달라 보이면 이름을 다시 읽어 확인한다: 전체 화면 공유에
 * 찍힌 우리 테두리나 1픽셀의 어긋남으로도 그림은 달라진다(D133)
 */
async function replacedInPlace(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  t: SkillRowTrack,
  slots: { name: Rect; cost: Rect | null; card: Rect | null },
  offset: number,
  aligned: boolean,
): Promise<boolean> {
  const mark = withoutTag(slots.name, slots.card);
  const seen = { sig: regionSignature(await ctx.analyzer.crop(frame.info.id, mark, 4096)), offset };
  const before = t.seen;
  const diff = before ? signatureMaxDiff(seen.sig, before.sig) : 0;
  // 스크롤한 뒤에는 칸이 몇 픽셀 어긋날 수 있어, 자리를 맞추지 못했으면 서명을 새로 잡기만 한다
  const still = !!before && Math.abs(before.offset - offset) < 1;
  const changed = still ? diff > CHANGED : aligned && diff > SCROLLED_CHANGED;
  const same = !changed || (await sameSkill(frame, ctx, t, slots));
  // 읽은 뒤에 적는다: 오류가 나면 다음 프레임에 다시 확인한다
  t.seen = seen;
  return !same;
}

/** 이름을 다시 읽어 같은 스킬인지 본다. 조금 다르게 읽히면 Pt까지 같아야 한다 */
async function sameSkill(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  t: SkillRowTrack,
  slots: { name: Rect; cost: Rect | null },
): Promise<boolean> {
  const known = voteKey(majorityVote(t.names, voteKey).value ?? '');
  const now = voteKey((await readRegion(frame, ctx, slots.name, { latin: true })).text ?? '');
  if (now && now === known) return true;
  const cost = majorityVote(t.costs).value;
  if (similarity(now, known) < SAME_NAME || cost === null || !slots.cost) return false;
  const c = await readRegion(frame, ctx, slots.cost, { numeric: true });
  return toNumber(c.text, 9999) === cost;
}

/**
 * 육성 중 스킬 화면(TRN-03): 줄마다 이름·힌트 Lv·필요 Pt. 스크롤 추적으로 같은 줄을 알아본다.
 * 지금 보이는 줄의 자리는 `training-skill-rows`로 따로 낸다(TRN-12).
 * 줄 위치는 프로필 regions의 'row0.name'·'row0.lv'·'row0.cost'와 다음 줄 'row1.name'(간격)으로 정한다.
 * 줄 카드 자리 'row0.card'가 있으면 카드 경계를 그림에서 찾아 줄 자리를 맞춘다(목록 중간에서 시작해도 읽는다).
 * 'pt'가 있으면 위쪽의 '현재 스킬 Pt'도 읽어 `training-skill-rows`에 담는다(B13).
 */
export function trainingSkillsRecognizer(
  /** 지금 화면에서 고른 표시가 보이는 줄(key → 이름)을 적어 둔다. 확인 창에서 이름을 못 읽었을 때 쓴다(D333) */
  picked: PickedRows = new Map(),
): ScreenRecognizer {
  let segment = 0;
  let offset = 0;
  let rows = new Map<number, SkillRowTrack>();
  let lastRows = '';
  /** 줄 모양(rowLayouts의 번호). 화면에 다시 들어와도 남는다 */
  let kind = 0;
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
      const layouts = rowLayouts(frame);
      if (!list || !layouts.length) return [];
      if (kind >= layouts.length) kind = 0;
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
        picked.clear();
      } else if (scroll.ok) offset += scroll.dy;
      const found = await attempt(ctx, 'skill phase', () =>
        findRows(frame, ctx, list, layouts, kind),
      );
      const measured = found?.phase ?? null;
      if (found && found.kind !== kind) {
        // '설명 생략'을 켜거나 껐다: 줄 번호가 처음부터 다시다
        kind = found.kind;
        segment++;
        offset = 0;
        rows = new Map();
        picked.clear();
      }
      const { name: n0, lv: lv0, cost: c0, card, step } = layouts[kind]!;
      if (typeof measured === 'number') {
        const d = measured - offset;
        offset += d - Math.round(d / step) * step;
      }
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
          `UmaCapture rows moving=${e.moving ? 1 : 0} shown=${e.rows.length} sure=${e.rows.filter((r) => r.sure).length} pt=${e.skillPt ?? 'n'}`,
        );
        if (ctx.emit) ctx.emit(e);
        else out.push(e);
      };
      // 움직임은 줄을 읽기(OCR) 전에 알린다: 표시를 바로 지워야 한다
      if (moving) show({ type: 'training-skill-rows', at: frame.at, moving, rows: [] });
      // 줄 간격이 프로필과 다르면(설명을 줄인 목록 등) 자리를 모르므로 읽지 않는다
      for (let k = -1; measured !== 'mismatch' && k * step < list.height + step; k++) {
        const dy = k * step - phase;
        const top = n0.y + dy;
        const bottom = Math.max(...[n0, lv0, c0].map((r) => (r ? r.y + dy + r.height : 0)));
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
            replacedInPlace(
              frame,
              ctx,
              before,
              { name, cost: c0 && { ...c0, y: c0.y + dy }, card },
              offset,
              typeof measured === 'number',
            ),
          ))
        ) {
          t = newTrack(t.changes + 1);
          rows.set(index, t);
        }
        let v = majorityVote(t.names, voteKey);
        // 다 읽은 줄도 이름은 그대로인 채 고르거나, 풀거나, 배운 것으로 바뀔 수 있다(D129, D196)
        if (!hidden && !moving && isSure(v) && c0) {
          const cost = { ...c0, y: c0.y + dy };
          const mark = await attempt(ctx, `skill row=${index}`, () => readMark(frame, ctx, cost));
          // − 자리만 가려졌으면 앞에서 본 것을 둔다: 배운 스킬은 되돌릴 수 없다(D408)
          const known = t.mark === 'learned' || t.mark === 'picked';
          if (mark && !(mark === 'covered' && known)) t.mark = mark;
          if (t.mark === 'none' && !t.costs.length) {
            // 표시가 있을 때 처음 본 줄이 풀렸다: 이제 보이는 힌트 Lv과 Pt를 읽는다
            t = newTrack(t.changes + 1);
            rows.set(index, t);
            v = majorityVote(t.names, voteKey);
          }
        }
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
          rect: rowRect(frame, slots, card, list, step, dy),
          name: nv.value,
          sure: isSure(nv),
        });
        if (!nv.value) continue;
        const learned = t.mark === 'learned';
        // 같은 줄이 바뀌며 key가 달라졌으면 앞의 것은 이제 없다
        for (const k of picked.keys())
          if (k !== key && k.split('~')[0] === key.split('~')[0]) picked.delete(k);
        if (t.mark === 'picked' && !hidden && isSure(nv))
          picked.set(key, { name: nv.value, shown: true });
        else picked.delete(key);
        const e: RecognitionEvent = {
          type: 'training-skill',
          at: frame.at,
          key,
          name: nv.value,
          hintLv: learned ? null : majorityVote(t.lvs).value,
          // 고른 줄의 Pt는 가려져 있다. 고르기 전에 읽었으면 그대로 둔다
          cost: learned ? null : majorityVote(t.costs).value,
          ...(learned ? { acquired: true } : {}),
          raw: nv.tally.map((x) => x.value),
        };
        const s = contentKey(e);
        if (s === t.last) continue;
        t.last = s;
        ctx.debug?.(
          `UmaCapture skill key=${e.key} name_len=${nv.value.length} votes=${nv.votes}/${nv.total} lv=${e.hintLv ?? 'n'} sp=${e.cost ?? 'n'}${t.mark === 'none' ? '' : ` mark=${t.mark}`}`,
        );
        out.push(e);
      }
      // 화면 밖의 줄은 [리셋]으로 풀렸어도 모른다: 보이는 것과 가려 둔다
      for (const [key, row] of picked) row.shown = visible.some((r) => r.key === key);
      if (!moving) {
        const pt = await attempt(ctx, 'skill pt', () => readPt(frame, ctx));
        show({
          type: 'training-skill-rows',
          at: frame.at,
          moving,
          rows: visible,
          ...(pt == null ? {} : { skillPt: pt }),
        });
      }
      return out;
    },
  };
}
