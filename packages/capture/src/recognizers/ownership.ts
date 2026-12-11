/**
 * 보유 우마무스메(CAP-03)·서포트 카드 + 돌파(CAP-04) 인식기.
 *
 * - 스크롤 추적으로 목록 좌표(내용 좌표)를 유지하고, 새로 드러난 부분만 ORB 대조한다(이미 찾은 카드는 다시 계산하지 않음).
 * - 같은 자리(위치 추적) 또는 같은 대표 id면 같은 후보로 합친다(중복 제거).
 * - 서포트는 보이는 카드마다 돌파 표시를 읽어 다수결로 정한다. 상세 화면이면 그림 대조 + 돌파로 교차 확인한다.
 * - 스크롤 추정이 실패하면 새 구간으로 보고 보이는 목록 전체를 다시 대조한다(id로 중복 제거).
 */
import type { CandidateAlternative, RecognitionEvent, RgbaPixels } from '@uma/schema/capture';
import {
  createTracker,
  findColorBand,
  majorityVote,
  normRect,
  type CandidateGroup,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { addRange, subtractRanges, type Range } from './ranges.ts';

type LB = 0 | 1 | 2 | 3 | 4;

/** inlier 수 → 일치도(0~1). 40개 이상이면 1 */
/**
 * 대조 점수 0~1 = inlier / full. 기본 40.
 * 보유 말 목록 카드(작은 정사각 초상)는 실기기 크기(접은 화면 720폭에서 약 110px)에서 inlier가 적다:
 * 폴드 실측·합성 스크롤에서 맞는 카드의 30%가 20 미만(점수 0.5 미만이라 자동 선택이 안 됨, 사용자 "약 50%만 인식").
 * 그래서 보유 말은 28을 만점으로 본다(14 inlier = 0.5: 맞는 카드 86% 자동 선택, 틀린 후보는 거의 그대로 남는다).
 */
export const matchScore = (count: number, full = 40): number =>
  Math.min(1, Math.max(0, count / full));
/** 보유 말 목록 카드의 만점 inlier(위 설명) */
export const CARD_FULL_INLIERS = 28;

interface Candidate {
  key: string;
  /** id → 최대 inlier */
  hits: Map<string, number>;
  seen: number;
  lbVotes: (LB | null)[];
  thumb?: RgbaPixels;
  /** 목록 좌표(구간 안) */
  x: number;
  y: number;
  segment: number;
  /** 자리(x, y)를 정한 때의 스크롤 위치: 그 뒤로 많이 움직였으면 추정 오차가 쌓였다 */
  placedAt: number;
  /** 자리를 정할 때 카드가 목록 안에 다 보였는가(가장자리에 걸친 카드의 대조 중심은 치우친다) */
  placedFull: boolean;
  lastEmitted: string;
}

const MAX_LB_VOTES = 7;

/**
 * 돌파 표 모으기: 다수결이지만, 0이 이겨도 0이 아닌 같은 값이 2표 이상이면 그 값을 쓴다.
 * 칸이 마름모를 조금만 벗어나도 둘레의 밝은 회색 그림이 '꺼짐'으로 읽혀 틀린 0이 쉽게 생기고,
 * 반대로 켜진 마름모 모양이 앞에서부터 이어져 우연히 읽히는 일은 드물다(실기기 "틀린 돌파는 대부분 0").
 */
export function limitBreakVote(votes: readonly (LB | null)[]): {
  value: LB | null;
  votes: number;
  conflict: boolean;
} {
  const all = majorityVote(votes);
  if (all.value === 0) {
    const lit = votes.filter((v): v is LB => v !== null && v > 0);
    if (lit.length >= 2) {
      const nz = majorityVote(lit);
      if (!nz.conflict && nz.votes >= 2)
        return { value: nz.value, votes: nz.votes, conflict: false };
    }
  }
  return { value: all.value, votes: all.votes, conflict: all.conflict };
}

export function alternativesOf(c: Pick<Candidate, 'hits'>, full = 40): CandidateAlternative[] {
  return [...c.hits.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({ id, count, score: matchScore(count, full) }));
}

export function ownershipRecognizer(target: 'cards' | 'supports'): ScreenRecognizer {
  const full = target === 'cards' ? CARD_FULL_INLIERS : 40;
  const kinds =
    target === 'cards' ? (['owned-cards'] as const) : (['support-list', 'support-detail'] as const);
  const byId = new Map<string, Candidate>();
  const all: Candidate[] = [];
  let tracker = createTracker<Candidate>(1, `${target}:`);
  let segment = 0;
  let offset = 0;
  let covered: Range[] = [];
  let nextKey = 0;

  /** 목록 끝 띠(미해방 구분 등)의 목록 내용 좌표: 이 아래 카드는 세지 않는다(구간마다) */
  let stopAt: number | null = null;
  const newSegment = (radius: number) => {
    segment++;
    offset = 0;
    covered = [];
    stopAt = null;
    tracker = createTracker<Candidate>(radius, `${target}:s${segment}:`);
  };

  const topId = (c: Candidate) => alternativesOf(c, full)[0]?.id ?? '';

  const toEvent = (c: Candidate, at: number): RecognitionEvent => {
    const lb = limitBreakVote(c.lbVotes);
    return {
      type: 'candidate',
      at,
      target,
      key: c.key,
      alternatives: alternativesOf(c, full),
      ...(target === 'supports'
        ? { limitBreak: lb.conflict ? null : lb.value, limitBreakVotes: lb.votes }
        : {}),
      ...(c.thumb ? { thumb: c.thumb } : {}),
      seen: c.seen,
    };
  };

  /** 바뀐 후보만 사건으로 */
  const emitIfChanged = (c: Candidate, at: number, out: RecognitionEvent[]) => {
    const lb = limitBreakVote(c.lbVotes);
    const sig = `${alternativesOf(c, full)
      .map((a) => `${a.id}:${a.count}`)
      .join(',')}|${lb.value}:${lb.votes}:${lb.conflict}|${c.seen}`;
    if (sig === c.lastEmitted) return;
    c.lastEmitted = sig;
    out.push(toEvent(c, at));
  };

  const merge = (c: Candidate, g: CandidateGroup) => {
    const before = topId(c);
    for (const h of g.hits) c.hits.set(h.id, Math.max(c.hits.get(h.id) ?? 0, h.count));
    c.seen++;
    const after = topId(c);
    if (after !== before) {
      if (byId.get(before) === c) byId.delete(before);
      if (!byId.has(after)) byId.set(after, c);
    }
  };

  async function upsert(
    g: CandidateGroup,
    content: { x: number; y: number },
    tileRect: Rect,
    frameId: number,
    ctx: RecognizerContext,
    full: boolean,
  ): Promise<Candidate> {
    const top = g.hits[0]!.id;
    const near = tracker.find(content)?.data;
    const existing = near ?? byId.get(top);
    if (existing) {
      merge(existing, g);
      if (!near) {
        // 다른 구간에서 이미 찾은 카드: 이 구간 자리도 기억
        tracker.assign(content, () => existing);
        existing.segment = segment;
        existing.x = content.x;
        existing.y = content.y;
        existing.placedAt = offset;
        existing.placedFull = full;
      }
      return existing;
    }
    const c: Candidate = {
      key: `${target}:${nextKey++}`,
      hits: new Map(g.hits.map((h) => [h.id, h.count])),
      seen: 1,
      lbVotes: [],
      x: content.x,
      y: content.y,
      segment,
      placedAt: offset,
      placedFull: full,
      lastEmitted: '',
    };
    try {
      c.thumb = await ctx.analyzer.crop(frameId, tileRect, 72);
    } catch {
      /* 썸네일 없이 */
    }
    tracker.assign(content, () => c);
    byId.set(top, c);
    all.push(c);
    return c;
  }

  async function detail(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<RecognitionEvent[]> {
    const { info } = frame;
    const layout = info.layout!;
    if (!layout.art) return [];
    const art = normRect(layout.art, info.area);
    const groups = await ctx.analyzer.match(info.id, art, 'supports');
    const g = groups.sort((a, b) => b.hits[0]!.count - a.hits[0]!.count)[0];
    if (!g) return [];
    const c = byId.get(g.hits[0]!.id);
    const cand =
      c ??
      (await (async () => {
        const n: Candidate = {
          key: `${target}:${nextKey++}`,
          hits: new Map(),
          seen: 0,
          lbVotes: [],
          x: -1,
          y: -1,
          segment: -1,
          placedAt: 0,
          placedFull: true,
          lastEmitted: '',
        };
        try {
          n.thumb = await ctx.analyzer.crop(info.id, art, 72);
        } catch {
          /* 없이 */
        }
        byId.set(g.hits[0]!.id, n);
        all.push(n);
        return n;
      })());
    merge(cand, g);
    if (layout.limitBreak) {
      const [read] = await ctx.analyzer.limitBreaks(info.id, [art], layout.limitBreak, 0.08);
      // 상세 화면은 크고 또렷하므로 두 표
      if (read && read.value !== null) cand.lbVotes.push(read.value, read.value);
      while (cand.lbVotes.length > MAX_LB_VOTES) cand.lbVotes.shift();
    }
    const out: RecognitionEvent[] = [];
    emitIfChanged(cand, frame.at, out);
    return out;
  }

  return {
    id: `ownership:${target}`,
    kinds,
    async recognize(frame, ctx) {
      const { info } = frame;
      const layout = info.layout;
      if (!layout) return [];
      if (info.kind === 'support-detail') return detail(frame, ctx);
      const list = info.list;
      if (!list || !layout.tile) return [];
      const tw = layout.tile.width * info.area.width;
      const th = tw * layout.tile.aspect;
      const half = th / 2;
      if (frame.kindChanged || !info.scroll || !info.scroll.ok) newSegment(Math.max(8, tw * 0.45));
      else offset += info.scroll.dy;

      const out: RecognitionEvent[] = [];
      if (layout.listStop) {
        const small = await ctx.analyzer.crop(info.id, list, 160);
        const s = layout.listStop;
        const row = findColorBand(small, s.color, s.tolerance, s.minFraction);
        if (row !== null) {
          const y = offset + (row / small.height) * list.height;
          stopAt = stopAt === null ? y : Math.min(stopAt, y);
        }
      }
      const visibleCenters: Range = [offset + half, offset + list.height - half];
      const gaps = subtractRanges(visibleCenters, covered);
      const gapTotal = gaps.reduce((s, [a, b]) => s + (b - a), 0);
      const touched = new Set<Candidate>();
      if (gaps.length && (gapTotal >= th * 0.3 || covered.length === 0)) {
        const pad = th * 0.15;
        const lo = Math.max(offset, gaps[0]![0] - half - pad);
        const hi = Math.min(offset + list.height, gaps[gaps.length - 1]![1] + half + pad);
        if (hi - lo >= th * 0.8) {
          const rect: Rect = {
            x: list.x,
            y: list.y + (lo - offset),
            width: list.width,
            height: hi - lo,
          };
          const groups = await ctx.analyzer.match(info.id, rect, target);
          for (const g of groups) {
            const content = { x: g.x, y: g.y - list.y + offset };
            // 목록 끝 띠 아래(미해방 회색 카드 등)는 보유가 아니다
            if (stopAt !== null && content.y > stopAt) continue;
            const tileRect = { x: g.x - tw / 2, y: g.y - half, width: tw, height: th };
            const full = tileRect.y >= list.y && tileRect.y + th <= list.y + list.height;
            const cand = await upsert(g, content, tileRect, info.id, ctx, full);
            touched.add(cand);
            ctx.debug?.(
              `UmaCapture card t=${target} id=${g.hits[0]!.id} inl=${g.hits[0]!.count} top=${topId(cand)} x=${Math.round(g.x)} y=${Math.round(g.y)} full=${full ? 1 : 0}`,
            );
          }
          covered = addRange(covered, [lo + half, hi - half]);
        }
      }
      // 돌파: 이 구간에서 자리를 아는 카드 중 마름모 줄이 목록 안에 보이는 것.
      // 아래쪽은 카드 전체가 아니라 마름모 줄(그림 위에서 first[1] 높이 + 여유 5%)만 보면 된다: 실기기 목록은
      // 아래 끝이 필터 줄이라 마지막 줄 카드가 더 올라가지 않는다(전에는 카드 중심이 아래에서 0.65장 위여야 해서
      // 목록 끝 1~2줄이 끝까지 읽히지 않았다)
      if (target === 'supports' && layout.limitBreak) {
        const lbRow = th * (layout.limitBreak.first[1] - 0.5 + 0.05);
        const visible = all.filter(
          (c) =>
            c.segment === segment &&
            c.y >= visibleCenters[0] &&
            c.y + lbRow <= offset + list.height &&
            // 자리를 정한 뒤 1.5장 넘게 움직이면 스크롤 추정 오차(실기기 720폭 마름모 약 5px)가 쌓여 칸이 마름모를
            // 벗어나고, 그 자리의 밝은 회색 그림을 '꺼짐'으로 읽는다: 그 뒤로는 돌파를 읽지 않는다
            Math.abs(offset - c.placedAt) <= th * 1.5 &&
            c.lbVotes.length < MAX_LB_VOTES,
        );
        // 가장자리에 걸쳐 자리를 정한 카드는 이제 다 보이면 그 카드 둘레만 다시 대조해 자리를 고친다
        for (const c of visible) {
          if (c.placedFull) continue;
          const top = list.y + (c.y - offset) - half;
          if (top < list.y) continue;
          c.placedFull = true; // 한 번만 시도
          const x0 = Math.max(list.x, Math.round(c.x - tw * 0.7));
          const y0 = Math.max(list.y, Math.round(top - th * 0.2));
          const x1 = Math.min(list.x + list.width, Math.round(c.x + tw * 0.7));
          const y1 = Math.min(list.y + list.height, Math.round(top + th * 1.2));
          const around: Rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
          const again = await ctx.analyzer.match(info.id, around, target);
          const id = topId(c);
          const g = again.find((x) => x.hits.some((h) => h.id === id));
          if (!g) continue;
          c.x = g.x;
          c.y = g.y - list.y + offset;
          c.placedAt = offset;
        }
        if (visible.length) {
          // 카드는 열 격자에 놓인다: 대조 중심의 가로 오차(실기기에서 카드 폭의 10% 안팎)를 열 가운데로 맞춘다
          const cols = layout.columns;
          const snapX = (x: number) => {
            if (!cols) return x;
            const pitch = list.width / cols;
            const i = Math.min(cols - 1, Math.max(0, Math.floor((x - list.x) / pitch)));
            const cx = list.x + (i + 0.5) * pitch;
            return Math.abs(cx - x) <= pitch * 0.25 ? cx : x;
          };
          const arts = visible.map((c) => ({
            x: snapX(c.x) - tw / 2,
            y: list.y + (c.y - offset) - half,
            width: tw,
            height: th,
          }));
          const reads = await ctx.analyzer.limitBreaks(info.id, arts, layout.limitBreak, 0.08);
          visible.forEach((c, i) => {
            c.lbVotes.push(reads[i]?.value ?? null);
            touched.add(c);
            if (ctx.debug) {
              const r = reads[i];
              const marks = (r?.marks ?? [])
                .map((m) => (m === null ? '?' : m ? '1' : '0'))
                .join('');
              const means = (r?.means ?? []).map((m) => (m ? m.join(',') : '-')).join('/');
              const v = limitBreakVote(c.lbVotes);
              ctx.debug(
                `UmaCapture lb id=${topId(c)} x=${Math.round(arts[i]!.x)} y=${Math.round(arts[i]!.y)} moved=${Math.round(offset - c.placedAt)} marks=${marks} rgb=${means} read=${r?.value ?? 'null'} votes=${c.lbVotes.map((x) => x ?? 'n').join(',')} final=${v.conflict ? 'null' : v.value}`,
              );
            }
          });
        }
      }
      for (const c of touched) emitIfChanged(c, frame.at, out);
      return out;
    },
    finish(at) {
      return all.length ? [{ type: 'list-end', at, target }] : [];
    },
  };
}
