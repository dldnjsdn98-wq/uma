/**
 * 보유 목록 화면(말·서포트) 읽기: 스크롤 추적으로 목록 좌표를 유지하고, 새로 드러난 부분만 대조하고,
 * 낮은 점수·돌파를 보이는 카드마다 다시 읽는다. 상태(구간·스크롤 위치·대조한 범위)는 세션 동안 이어진다.
 */
import type { RecognitionEvent, ScreenLayout } from '@uma/schema/capture';
import {
  createTracker,
  findColorBand,
  overlaps,
  regionSignature,
  signatureDiff,
  type CandidateGroup,
  type FrameInfo,
  type LimitBreakRead,
  type MatchParams,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import {
  alternativesOf,
  limitBreakVote,
  type Candidate,
  type CandidateStore,
} from './candidates.ts';
import { addRange, intersect, subtractRanges, type Range } from './ranges.ts';
import { alignRowsToBottomEdge } from './row-align.ts';

/** 자동 선택 기준(기본 0.5) 미만 카드를 다시 대조하는 최대 횟수 */
const LOW_RETRIES = 2;
/** 한 프레임에 다시 대조하는 낮은 점수 카드 수(한 번에 실기기 0.5초 안팎: 여러 장이면 그동안 스크롤을 놓친다) */
const LOW_PER_FRAME = 2;
const LOW_SCORE = 0.5;
/**
 * 말 목록의 특징점 수: 목록 전체(카드 25~30장)를 한 번에 보면 기본 6000개로는 색이 옅은 카드가 몫을 못 받아 빠졌다
 * (D89, 태블릿 하루 우라라). 넓이에 맞춰 늘린다. 스크롤 뒤 새로 드러난 좁은 줄은 기본과 같다
 */
const UMA_LIST_MATCH: Partial<MatchParams> = {
  featureBudget: { min: 6000, max: 16000, pxPerFeature: 75 },
};
/** 목록 그림 서명 평균 차이가 이보다 크면 '바뀜'(카드가 다른 카드로 바뀐 정도, JPEG 잡음은 2~3) */
const LIST_CHANGED = 12;

/** 오버레이가 카드 넓이를 이보다 많이 가리면 읽지 않는다 */
const HIDDEN_SHARE = 0.4;

/** 사각형 a 중 b에 가린 넓이 비율(0~1) */
function overlapFraction(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.max(1, a.width * a.height) : 0;
}

/**
 * 오버레이가 카드를 40% 넘게 가리는 카드 중심의 화면 세로 범위(가로는 가장 많이 겹치는 자리로 본다).
 * 카드를 그만큼 가릴 수 없는 작은 버블이거나 목록 옆에 있으면 null
 */
function hiddenCenters(o: Rect, list: Rect, tw: number, th: number): Range | null {
  const width = Math.min(o.x + o.width, list.x + list.width) - Math.max(o.x, list.x);
  if (width <= 0) return null;
  const need = (HIDDEN_SHARE * tw * th) / Math.max(1, Math.min(width, tw));
  if (need > Math.min(o.height, th)) return null;
  return [o.y + need - th / 2, o.y + o.height - need + th / 2];
}

/** 이 프레임의 목록 치수(픽셀) */
interface ListView {
  info: FrameInfo;
  layout: ScreenLayout;
  list: Rect;
  /** 카드 폭·높이·높이 절반 */
  tw: number;
  th: number;
  half: number;
}

function listView(info: FrameInfo): ListView | null {
  const { layout, list } = info;
  if (!layout?.tile || !list) return null;
  const tw = layout.tile.width * info.area.width;
  const th = tw * layout.tile.aspect;
  return { info, layout, list, tw, th, half: th / 2 };
}

/** 카드는 열 격자에 놓인다: 대조 중심의 가로 오차(실기기에서 카드 폭의 10% 안팎)를 열 가운데로 맞춘다 */
function snapToColumn(x: number, list: Rect, cols: number | undefined): number {
  if (!cols) return x;
  const pitch = list.width / cols;
  const i = Math.min(cols - 1, Math.max(0, Math.floor((x - list.x) / pitch)));
  const cx = list.x + (i + 0.5) * pitch;
  return Math.abs(cx - x) <= pitch * 0.25 ? cx : x;
}

/** 스크롤 추정이 성공했고 거의 움직이지 않았다 */
const isStill = (info: FrameInfo) => !!info.scroll?.ok && Math.abs(info.scroll.dy) < 1;

const votesText = (c: Candidate) => c.lbVotes.map((x) => x ?? 'n').join(',');

export function createCardListReader(store: CandidateStore): ScreenRecognizer['recognize'] {
  const { target } = store;
  let tracker = createTracker<Candidate>(1, `${target}:`);
  let segment = 0;
  let offset = 0;
  let covered: Range[] = [];
  /** 오버레이에 가린 채 대조해 본 범위: 가려진 동안은 되풀이하지 않고, 치우면 다시 대조한다 */
  let veiled: Range[] = [];
  /** 목록 끝 띠(미해방 구분 등)의 목록 내용 좌표: 이 아래 카드는 세지 않는다(구간마다) */
  let stopAt: number | null = null;
  /** 직전 목록 프레임의 목록 그림 서명(스크롤 추정 확인용) */
  let lastListSig: Uint8Array | null = null;
  /** 바뀌었지만 아직 사건으로 내지 않은 후보. 뒤 단계의 대조가 실패한 프레임의 것은 다음 프레임에 낸다 */
  const touched = new Set<Candidate>();

  const newSegment = (radius: number) => {
    segment++;
    offset = 0;
    covered = [];
    veiled = [];
    stopAt = null;
    tracker = createTracker<Candidate>(radius, `${target}:s${segment}:`);
  };

  /** 후보 카드의 화면 위쪽 y */
  const topOf = (c: Candidate, v: ListView) => v.list.y + (c.y - offset) - v.half;

  /** 후보 카드들을 모두 담는 둘레만 다시 대조한다 */
  const matchAround = (cards: readonly Candidate[], v: ListView, ctx: RecognizerContext) => {
    const { list, tw, th } = v;
    const xs = cards.map((c) => c.x);
    const tops = cards.map((c) => topOf(c, v));
    const x = Math.max(list.x, Math.round(Math.min(...xs) - tw * 0.7));
    const y = Math.max(list.y, Math.round(Math.min(...tops) - th * 0.2));
    const x1 = Math.min(list.x + list.width, Math.round(Math.max(...xs) + tw * 0.7));
    const y1 = Math.min(list.y + list.height, Math.round(Math.max(...tops) + th * 1.2));
    return ctx.analyzer.match(v.info.id, { x, y, width: x1 - x, height: y1 - y }, target);
  };

  /** 지금까지 바뀐 후보를 사건으로 */
  const takeTouched = (at: number): RecognitionEvent[] => {
    const out: RecognitionEvent[] = [];
    for (const c of touched) store.emitIfChanged(c, at, out);
    touched.clear();
    return out;
  };

  /** 다시 대조하는 데 시간이 걸리므로, 그 전에 이미 찾은 후보를 먼저 낸다 */
  const flush = (ctx: RecognizerContext, at: number) => {
    if (ctx.emit) for (const e of takeTouched(at)) ctx.emit(e);
  };

  /** 스크롤 위치를 옮기거나 새 구간을 연다. 진단용으로 목록 그림이 얼마나 바뀌었는지 돌려준다 */
  async function advance(frame: AnalyzedFrame, v: ListView, ctx: RecognizerContext) {
    const { info } = v;
    // 스크롤 추정이 '멈춤'(dy≈0)인데 목록 그림이 크게 바뀌었으면 추정을 믿지 않고 새 구간으로 다시 대조한다.
    // (APK 111: 스크롤 뒤 dy=0·match=0으로 새 카드를 대조하지 않았다. 원인이 무엇이든 이 경우는 다시 본다)
    const sig = regionSignature(await ctx.analyzer.crop(info.id, v.list, 64), 8, 24);
    const change = lastListSig ? signatureDiff(sig, lastListSig) : 0;
    lastListSig = sig;
    const stillButChanged = isStill(info) && change > LIST_CHANGED;
    if (frame.kindChanged || !info.scroll || !info.scroll.ok || stillButChanged)
      newSegment(Math.max(8, v.tw * 0.45));
    else offset += info.scroll.dy;
    return { change, stillButChanged };
  }

  async function findListEnd(v: ListView, ctx: RecognizerContext) {
    const s = v.layout.listStop;
    if (!s) return;
    const small = await ctx.analyzer.crop(v.info.id, v.list, 160);
    const row = findColorBand(small, s.color, s.tolerance, s.minFraction);
    if (row === null) return;
    const y = offset + (row / small.height) * v.list.height;
    stopAt = stopAt === null ? y : Math.min(stopAt, y);
  }

  /** 이 자리 대조 결과에 후보의 대표 카드가 있는가 */
  const hasTop = (g: CandidateGroup, c: Candidate) => {
    const id = store.topId(c);
    return g.hits.some((h) => h.id === id);
  };

  /** 대조한 카드를 같은 자리 또는 같은 대표 id의 후보에 합치거나 새 후보로 넣는다 */
  async function upsert(
    g: CandidateGroup,
    content: { x: number; y: number },
    tileRect: Rect,
    frameId: number,
    ctx: RecognizerContext,
    placedFull: boolean,
  ): Promise<Candidate> {
    const top = g.hits[0]!.id;
    const place = { x: content.x, y: content.y, segment, placedAt: offset, placedFull };
    const near = tracker.find(content)?.data;
    const existing = near ?? store.byTopId(top);
    if (existing) {
      store.merge(existing, g);
      if (!near) {
        // 다른 구간에서 이미 찾은 카드: 이 구간 자리도 기억
        tracker.assign(content, () => existing);
        Object.assign(existing, place);
      } else if (!existing.placedFull && placedFull && hasTop(g, existing)) {
        // 가장자리에 걸쳐 정한 자리를, 이제 다 보이는 카드의 자리로 고친다
        Object.assign(existing, place);
      }
      return existing;
    }
    const c = await store.add(top, tileRect, frameId, ctx, place);
    store.merge(c, g);
    tracker.assign(content, () => c);
    return c;
  }

  /** 새로 드러난 부분(아직 대조하지 않은 카드 중심 범위)만 대조한다 */
  async function matchNewRows(
    v: ListView,
    ctx: RecognizerContext,
    moved: { change: number; stillButChanged: boolean },
  ) {
    const { info, list, tw, th, half } = v;
    // 불투명한 창에 통째로 가린 줄은 대조 결과가 아예 없어 아래 skipped로는 알 수 없다: 자리로 계산한다(D313)
    const hidden = (info.occlusions ?? [])
      .map((o) => hiddenCenters(o, list, tw, th))
      .filter((r) => r !== null)
      .map(([a, b]): Range => [a - list.y + offset, b - list.y + offset]);
    const tried = veiled.flatMap((r) =>
      hidden.map((h) => intersect(r, h)).filter((x) => x !== null),
    );
    const gaps = subtractRanges(
      [offset + half, offset + list.height - half],
      tried.reduce(addRange, covered),
    );
    const gapTotal = gaps.reduce((s, [a, b]) => s + (b - a), 0);
    const willMatch = gaps.length > 0 && (gapTotal >= th * 0.3 || covered.length === 0);
    // 목록 프레임 요약(스크롤 뒤 새 카드가 대조되지 않을 때 원인을 본다: 스크롤 추정·덜 본 높이·가림)
    ctx.debug?.(
      `UmaCapture list t=${target} seg=${segment} off=${Math.round(offset)} dy=${info.scroll ? Math.round(info.scroll.dy) : '-'} ok=${info.scroll ? (info.scroll.ok ? 1 : 0) : '-'} chg=${Math.round(moved.change)}${moved.stillButChanged ? '!' : ''} gap=${Math.round(gapTotal)} match=${willMatch ? 1 : 0} occl=${info.occlusions?.length ?? 0}`,
    );
    if (!willMatch) return;
    const pad = th * 0.15;
    const lo = Math.max(offset, gaps[0]![0] - half - pad);
    const hi = Math.min(offset + list.height, gaps[gaps.length - 1]![1] + half + pad);
    if (hi - lo < th * 0.8) return;
    const groups = await ctx.analyzer.match(
      info.id,
      { x: list.x, y: list.y + (lo - offset), width: list.width, height: hi - lo },
      target,
      target === 'cards' ? UMA_LIST_MATCH : undefined,
    );
    const skipped: Range[] = [];
    for (const g of groups) {
      const content = { x: g.x, y: g.y - list.y + offset };
      // 목록 끝 띠 아래(미해방 회색 카드 등)는 보유가 아니다
      if (stopAt !== null && content.y > stopAt) continue;
      const tileRect = { x: g.x - tw / 2, y: g.y - half, width: tw, height: th };
      // 앱 자신의 오버레이(버블·패널)가 카드를 많이(40% 넘게) 가리면 읽지 않고, 그 줄은 대조한 것으로 치지 않는다
      // (패널을 닫으면 다시 대조. APK 109: 덮인 채 '대조함'으로 남아 일시정지·재개 전까지 안 잡혔다).
      // 작은 버블이 조금 걸친 카드는 그대로 대조한다(그 카드가 영영 빠지지 않게)
      if (info.occlusions?.some((o) => overlapFraction(tileRect, o) > HIDDEN_SHARE)) {
        skipped.push([content.y - half, content.y + half]);
        continue;
      }
      const inside = tileRect.y >= list.y && tileRect.y + th <= list.y + list.height;
      const cand = await upsert(g, content, tileRect, info.id, ctx, inside);
      touched.add(cand);
      if (ctx.debug) ctx.debug(cardLine(g, cand, inside));
    }
    let done: Range[] = [[lo + half, hi - half]];
    for (const h of hidden) {
      const under = intersect([lo + half, hi - half], h);
      if (under) veiled = addRange(veiled, under);
    }
    for (const sk of [...skipped, ...hidden]) done = done.flatMap((r) => subtractRanges(r, [sk]));
    for (const r of done) covered = addRange(covered, r);
    if (skipped.length) ctx.debug?.(`UmaCapture occl t=${target} skipped=${skipped.length}`);
  }

  /**
   * 카드 진단 줄. 서포트는 지금까지 모은 돌파 표도 붙인다: 같은 자리를 다시 읽으면 lb 줄이 나오지 않으므로
   * (진단을 켜기 전에 이미 표를 모은 카드, APK 106 "lb 줄 0개") 카드 줄에서 돌파 상태를 본다
   */
  const cardLine = (g: CandidateGroup, c: Candidate, inside: boolean) => {
    const lb = target === 'supports' ? limitBreakVote(c.lbVotes) : null;
    return `UmaCapture card t=${target} id=${g.hits[0]!.id} inl=${g.hits[0]!.count} top=${store.topId(c)} x=${Math.round(g.x)} y=${Math.round(g.y)} full=${inside ? 1 : 0}${lb ? ` lb=${lb.conflict ? 'null' : lb.value} votes=${votesText(c) || '-'}` : ''}`;
  };

  /**
   * 점수가 낮은 카드(자동 선택 기준 미만)는 멈춘 화면에서 목록 안에 다 보일 때 그 카드 둘레만 다시 대조한다(최대 2번).
   * 점수는 프레임마다의 최대 inlier라, 한 프레임에서 낮게 나온 카드(실기기 하루 우라라 inl 8 → 29%)도
   * 다른 프레임(등장 애니메이션이 끝난 뒤·JPEG 잡음이 다른 프레임)에서 오를 수 있다. 다른 카드로 바꾸지는 않는다
   */
  async function retryLowScores(v: ListView, ctx: RecognizerContext, at: number) {
    let left = LOW_PER_FRAME;
    for (const c of store.all) {
      if (!left) return;
      if (c.segment !== segment || (c.retries ?? 0) >= LOW_RETRIES) continue;
      const best = alternativesOf(c, store.full)[0];
      if (!best || best.score >= LOW_SCORE) continue;
      const top = topOf(c, v);
      if (top < v.list.y || top + v.th > v.list.y + v.list.height) continue;
      left--;
      flush(ctx, at);
      const again = await matchAround([c], v, ctx);
      c.retries = (c.retries ?? 0) + 1;
      const g = again.find((x) => x.hits.some((h) => h.id === best.id));
      const inl = g?.hits.find((h) => h.id === best.id)?.count ?? 0;
      if (inl > (c.hits.get(best.id) ?? 0)) {
        store.promote(c, best.id, inl);
        touched.add(c);
      }
      ctx.debug?.(
        `UmaCapture retry t=${target} id=${best.id} try=${c.retries} inl=${inl} best=${c.hits.get(best.id) ?? 0}`,
      );
    }
  }

  /**
   * 가장자리에 걸쳐 자리를 정한 카드가 이제 다 보이면 자리를 고친다(카드마다 한 번만). 대개는 새 줄 대조(upsert)가
   * 고치고, 새로 드러난 높이가 적어 그 대조를 하지 않은 때만 여기서 한꺼번에 다시 대조한다. 카드마다 따로 대조하면
   * 한 줄(5장)에 실기기에서 3초 넘게 걸렸다(APK 118)
   */
  async function fixEdgePlaces(
    cards: readonly Candidate[],
    v: ListView,
    ctx: RecognizerContext,
    at: number,
  ) {
    const edge = cards.filter((c) => !c.placedFull && topOf(c, v) >= v.list.y);
    if (!edge.length) return;
    flush(ctx, at);
    const again = await matchAround(edge, v, ctx);
    for (const c of edge) {
      c.placedFull = true;
      const near = again
        .filter((g) => hasTop(g, c))
        .map((g) => ({ g, d: Math.hypot(g.x - c.x, g.y - (v.list.y + c.y - offset)) }))
        .sort((p, q) => p.d - q.d)[0];
      if (!near || near.d > v.th) continue;
      c.x = near.g.x;
      c.y = near.g.y - v.list.y + offset;
      c.placedAt = offset;
    }
  }

  /**
   * 돌파: 이 구간에서 자리를 아는 카드 중 마름모 줄이 목록 안에 보이는 것.
   * 아래쪽은 카드 전체가 아니라 마름모 줄(그림 위에서 first[1] 높이 + 여유 5%)만 보면 된다: 실기기 목록은
   * 아래 끝이 필터 줄이라 마지막 줄 카드가 더 올라가지 않는다(전에는 카드 중심이 아래에서 0.65장 위여야 해서
   * 목록 끝 1~2줄이 끝까지 읽히지 않았다)
   */
  async function readLimitBreaks(
    v: ListView,
    ctx: RecognizerContext,
    limitBreak: NonNullable<ScreenLayout['limitBreak']>,
    at: number,
  ) {
    const { info, list, tw, th, half } = v;
    const lbRow = th * (limitBreak.first[1] - 0.5 + 0.05);
    const visible = store.all.filter(
      (c) =>
        c.segment === segment &&
        c.y >= offset + half &&
        c.y + lbRow <= offset + list.height &&
        // 자리를 정한 뒤 1.5장 넘게 움직이면 스크롤 추정 오차(실기기 720폭 마름모 약 5px)가 쌓여 칸이 마름모를
        // 벗어나고, 그 자리의 밝은 회색 그림을 '꺼짐'으로 읽는다: 그 뒤로는 돌파를 읽지 않는다
        Math.abs(offset - c.placedAt) <= th * 1.5 &&
        !store.votesFull(c),
    );
    if (!visible.length) return;
    await fixEdgePlaces(visible, v, ctx, at);
    const arts = visible.map((c) => ({
      x: snapToColumn(c.x, list, v.layout.columns) - tw / 2,
      y: topOf(c, v),
      width: tw,
      height: th,
    }));
    // 같은 줄 카드는 같은 높이: 줄마다 카드 아래 테두리(카드 폭 전체의 가로 경계)를 찾아 위치를 맞춘다.
    // 대조 중심 하나의 세로 오차(실기기 5~10px)가 6~8px 마름모를 벗어나게 하던 문제(APK 104 태블릿)
    await alignRowsToBottomEdge(ctx, info.id, arts, th, list);
    const reads = await ctx.analyzer.limitBreaks(info.id, arts, limitBreak, 0.08);
    visible.forEach((c, i) => {
      // 오버레이(패널 흰 바탕)에 걸린 카드의 돌파는 표로 세지 않는다(APK 108: 패널을 읽어 marks=0000)
      const a = arts[i]!;
      const row = { x: a.x, y: a.y + a.height * 0.75, width: a.width, height: a.height * 0.3 };
      if (info.occlusions?.some((o) => overlaps(row, o))) return;
      // 같은 화면 자리를 다시 읽은 것은 한 표로(멈춘 화면에서 틀린 자리 하나가 7표가 되지 않게)
      const spot = `${Math.round(a.x)},${Math.round(a.y)}`;
      if (c.lastVoteAt === spot) return;
      c.lastVoteAt = spot;
      store.vote(c, reads[i]?.value ?? null);
      touched.add(c);
      if (ctx.debug) ctx.debug(limitBreakLine(c, a, reads[i]));
    });
  }

  const limitBreakLine = (c: Candidate, art: Rect, r: LimitBreakRead | undefined) => {
    const marks = (r?.marks ?? []).map((m) => (m === null ? '?' : m ? '1' : '0')).join('');
    const means = (r?.means ?? []).map((m) => (m ? m.join(',') : '-')).join('/');
    const v = limitBreakVote(c.lbVotes);
    return `UmaCapture lb id=${store.topId(c)} x=${Math.round(art.x)} y=${Math.round(art.y)} moved=${Math.round(offset - c.placedAt)} marks=${marks} rgb=${means} read=${r?.value ?? 'null'} votes=${votesText(c)} final=${v.conflict ? 'null' : v.value}`;
  };

  return async (frame, ctx) => {
    const v = listView(frame.info);
    if (!v) return [];
    const moved = await advance(frame, v, ctx);
    await findListEnd(v, ctx);
    await matchNewRows(v, ctx, moved);
    if (isStill(v.info)) await retryLowScores(v, ctx, frame.at);
    if (target === 'supports' && v.layout.limitBreak)
      await readLimitBreaks(v, ctx, v.layout.limitBreak, frame.at);
    return takeTouched(frame.at);
  };
}
