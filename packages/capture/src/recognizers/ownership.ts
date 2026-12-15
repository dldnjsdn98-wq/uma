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
  binarizeForOcr,
  binarizeWhitish,
  createTracker,
  findColorBand,
  majorityVote,
  normRect,
  overlaps,
  regionSignature,
  signatureDiff,
  signatureMaxDiff,
  type CandidateGroup,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { addRange, subtractRanges, type Range } from './ranges.ts';
import { cleanOcrText } from './factor.ts';
import {
  createSupportNameIndex,
  crossCheck,
  type NameMatch,
  type SupportName,
  type SupportNameIndex,
} from './support-name.ts';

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
  /** 마지막으로 돌파 표를 넣은 화면 자리(같은 자리를 다시 읽은 표는 세지 않는다) */
  lastVoteAt?: string;
  /** 점수가 낮아 멈춘 화면에서 다시 대조한 횟수 */
  retries?: number;
  lastEmitted: string;
}

const MAX_LB_VOTES = 7;
const SIG_COLS = 24;
const SIG_ROWS = 16;

/** 그림 칸 서명 격자(SIG_COLS×SIG_ROWS) 중 오버레이와 겹치는 칸 */
function occludedCells(art: Rect, occ: readonly Rect[] | undefined): boolean[] {
  const out = new Array<boolean>(SIG_COLS * SIG_ROWS).fill(false);
  if (!occ?.length) return out;
  for (let r = 0; r < SIG_ROWS; r++)
    for (let c = 0; c < SIG_COLS; c++) {
      const cell = {
        x: art.x + (c * art.width) / SIG_COLS,
        y: art.y + (r * art.height) / SIG_ROWS,
        width: art.width / SIG_COLS,
        height: art.height / SIG_ROWS,
      };
      out[r * SIG_COLS + c] = occ.some((o) => overlaps(cell, o));
    }
  return out;
}

/** 가린 칸을 뺀 서명 최대 차이(길이가 다르면 255) */
function maskedMaxDiff(a: Uint8Array, b: Uint8Array, mask: readonly boolean[]): number {
  if (a.length !== b.length) return 255;
  let m = 0;
  for (let i = 0; i < a.length; i++) if (!mask[i]) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

/** 사각형 a 중 b에 가린 넓이 비율(0~1) */
function overlapFraction(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.max(1, a.width * a.height) : 0;
}

/** 자동 선택 기준(기본 0.5) 미만 카드를 다시 대조하는 최대 횟수 */
const LOW_RETRIES = 2;
const LOW_SCORE = 0.5;
/** 상세 화면 이름 줄 서명이 이만큼 안쪽이면 같은 카드로 보고 다시 읽지 않는다 */
const NAME_SAME = 10;
/** 상세 화면 그림 칸 서명이 이만큼 안쪽이면 같은 화면으로 보고 건너뛴다 */
const DETAIL_SAME = 8;
/** 카드를 못 정한 상세 그림을 다시 보는 최대 횟수 */
const DETAIL_TRIES = 3;
/** 목록 그림 서명 평균 차이가 이보다 크면 '바뀜'(카드가 다른 카드로 바뀐 정도, JPEG 잡음은 2~3) */
const LIST_CHANGED = 12;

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

/** 카드 아래 테두리 찾는 범위(카드 높이 비율, 위아래) */
const EDGE_SEARCH = 0.09;
/** 줄 사이 빈 곳(아래 카드 테두리 → 다음 줄 카드 위 테두리) 기본값(카드 높이 비율, 폴드·태블릿 실측 약 0.15) */
const ROW_GAP = 0.15;

const median = (xs: readonly number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor((v.length - 1) / 2);
  return v.length % 2 ? v[m]! : (v[m]! + v[m + 1]!) / 2;
};

/**
 * 같은 줄(세로 위치가 카드 높이의 35% 안) 카드의 그림 사각형 y를 줄 하나로 맞춘다(arts를 고친다).
 * 줄 중앙값 둘레 ±EDGE_SEARCH 안에서 "카드 아래 테두리"를 찾는다: 카드 폭 가운데 80%에 걸친 가로 밝기 경계가 세고,
 * 그 밑 줄 사이 간격(gap px)은 경계가 거의 없는 높이. 경계 하나만 보면 대조 오차로 중앙값이 밀렸을 때 다음 줄 카드의
 * 위 테두리(밑이 그림)를 잡는다.
 * 줄 간격은 이 프레임의 줄 중앙값 간격 − 카드 높이(줄이 하나면 ROW_GAP). 뚜렷하지 않으면(최고값이 중앙값의
 * 1.3배 미만) 줄 중앙값만 쓴다. 대조 중심 하나의 세로 오차(실기기 5~10px)가 6~8px 마름모를 벗어나게 하던 문제(APK 104).
 */
export async function alignRowsToBottomEdge(
  ctx: RecognizerContext,
  frameId: number,
  arts: Rect[],
  th: number,
  list: Rect,
): Promise<void> {
  const order = arts.map((_, i) => i).sort((a, b) => arts[a]!.y - arts[b]!.y);
  const rows: number[][] = [];
  for (const i of order) {
    const row = rows[rows.length - 1];
    if (row && arts[i]!.y - arts[row[row.length - 1]!]!.y <= th * 0.35) row.push(i);
    else rows.push([i]);
  }
  const bases = rows.map((row) => median(row.map((i) => arts[i]!.y)));
  const pitches = bases
    .slice(1)
    .map((b, i) => b - bases[i]!)
    .filter((d) => d > th);
  const gap = Math.round(
    pitches.length ? Math.min(th * 0.4, Math.max(2, median(pitches) - th)) : th * ROW_GAP,
  );
  const R = Math.max(4, Math.round(th * EDGE_SEARCH));
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    const base = bases[r]!;
    let best = 0;
    const x0 = Math.max(list.x, Math.round(Math.min(...row.map((i) => arts[i]!.x))));
    const x1 = Math.min(
      list.x + list.width,
      Math.round(Math.max(...row.map((i) => arts[i]!.x + arts[i]!.width))),
    );
    const y0 = Math.round(base + th - R - 2);
    const y1 = Math.min(list.y + list.height, Math.round(base + th + R + gap + 2));
    if (x1 - x0 > 4 && y0 >= list.y && y1 - y0 > 2 * R) {
      const strip = await ctx.analyzer.crop(
        frameId,
        { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
        4096,
      );
      const lum = (x: number, y: number) => {
        const o = (y * strip.width + x) * 4;
        return strip.data[o]! * 0.299 + strip.data[o + 1]! * 0.587 + strip.data[o + 2]! * 0.114;
      };
      const k = strip.width / (x1 - x0);
      /** 높이 y(프레임)의 가로 경계 세기: 줄 카드들 폭 가운데 80% 평균. 띠 밖이면 0 */
      const edge = (y: number) => {
        const yy = Math.round((y - y0) * k);
        if (yy < 1 || yy >= strip.height - 1) return 0;
        let sum = 0;
        let n = 0;
        for (const i of row) {
          const a = arts[i]!;
          const xa = Math.max(0, Math.round((a.x + a.width * 0.1 - x0) * k));
          const xb = Math.min(strip.width, Math.round((a.x + a.width * 0.9 - x0) * k));
          for (let x = xa; x < xb; x++) {
            sum += Math.abs(lum(x, yy - 1) - lum(x, yy + 1));
            n++;
          }
        }
        return n ? sum / n : 0;
      };
      // 카드 아래 테두리 = 센 경계 + 그 밑 줄 사이 빈 곳(경계가 거의 없는 gap px). 다음 줄 카드의 위 테두리 밑은 그림이라
      // 경계가 많다: 점수 = 경계 − 2 × 밑 빈 곳 평균 경계
      const scores: number[] = [];
      for (let d = -R; d <= R; d++) {
        const yb = base + th + d;
        let below = 0;
        let n = 0;
        for (let j = 2; j < gap - 1; j++) {
          below += edge(yb + j);
          n++;
        }
        scores.push(Math.max(0, edge(yb) - (2 * below) / Math.max(1, n)));
      }
      const top = Math.max(...scores);
      if (top > 0 && top >= median(scores) * 1.3) best = scores.indexOf(top) - R;
    }
    for (const i of row) arts[i]!.y = base + best;
  }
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

  /** 서포트 상세 카드명(CAP-04): 도감 색인(옵션 배열이 바뀌면 다시 만든다)과 마지막 판독(글자 영역 서명이 같으면 다시 읽지 않는다) */
  let nameIndex: { src: readonly SupportName[]; index: SupportNameIndex } | null = null;
  let lastName: { sig: Uint8Array; orbTop: string; match: NameMatch | null } | null = null;
  /** 마지막으로 처리한 상세 화면의 그림 칸 서명 */
  let lastDetailSig: Uint8Array | null = null;
  /** 마지막 상세 그림에서 카드를 정했는지, 같은 그림으로 몇 번 보았는지 */
  let detailDone = false;
  let detailTries = 0;
  /** 직전 목록 프레임의 목록 그림 서명(스크롤 추정 확인용) */
  let lastListSig: Uint8Array | null = null;

  /** 영역 하나를 한 줄 OCR(밝기 이진화와 흰빛 이진화 중 신뢰도 높은 쪽). 글자 없는 평평한 영역은 null */
  async function readLine(frameId: number, rect: Rect, ctx: RecognizerContext) {
    const img = await ctx.analyzer.crop(frameId, rect, 4096);
    const sig = regionSignature(img);
    let lo = 255;
    let hi = 0;
    for (const v of sig) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (hi - lo < 12 || !ctx.ocr) return { text: null, sig };
    let best: { text: string; conf: number } | null = null;
    for (const bin of [binarizeForOcr(img), binarizeWhitish(img)]) {
      const res = await ctx.ocr.recognize(bin, { psm: 7, signal: ctx.signal });
      const conf = res.lines.length
        ? res.lines.reduce((sum, l) => sum + l.confidence, 0) / res.lines.length
        : 0;
      const text = cleanOcrText(res.text);
      if (text && (!best || conf > best.conf)) best = { text, conf };
    }
    return { text: best?.text ?? null, sig };
  }

  /** 상세 화면 칭호·이름 판독 → 도감 대조. 읽을 수 없으면 null */
  async function readDetailName(
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    orbTop: string,
  ): Promise<NameMatch | null> {
    const list = ctx.options.supportNames;
    const regions = frame.info.layout?.regions;
    if (!ctx.ocr || !list?.length || (!regions?.name && !regions?.nameBlock)) return null;
    if (nameIndex?.src !== list) nameIndex = { src: list, index: createSupportNameIndex(list) };
    if (!regions.name && regions.nameBlock) {
      // 실기기 위치를 아직 모르는 화면: 칭호·이름이 있을 넓은 칸을 여러 줄로 읽고 줄마다 맞춰 본다
      const rect = normRect(regions.nameBlock, frame.info.area);
      const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
      const sig = regionSignature(img, 48, 8);
      if (
        lastName &&
        lastName.orbTop === orbTop &&
        signatureMaxDiff(sig, lastName.sig) <= NAME_SAME
      )
        return lastName.match;
      // 대화상자 본문은 밝은 바탕 위 어두운 글씨(실측 우마무스메 상세): 밝기 이진화, 줄 2~3개 높이
      const res = await ctx.ocr.recognize(binarizeForOcr(img, 144), { psm: 6, signal: ctx.signal });
      const lines = res.lines.map((l) => cleanOcrText(l.text)).filter(Boolean);
      const best = lines.length ? { lines } : null;
      const match = best ? nameIndex.index.matchLines(best.lines) : null;
      lastName = { sig, orbTop, match };
      return match;
    }
    if (!regions.name) return null;
    const nameRect = normRect(regions.name, frame.info.area);
    const titleRect = regions.title ? normRect(regions.title, frame.info.area) : null;
    // 같은 카드를 보고 있으면(칭호~이름 줄 서명이 거의 같음) 지난 판독을 쓴다.
    // 이름 줄만 보면 같은 캐릭터의 다른 의상(이름이 같다)을 같은 카드로 착각한다
    const top = titleRect ? Math.min(titleRect.y, nameRect.y) : nameRect.y;
    const both: Rect = titleRect
      ? {
          x: Math.min(titleRect.x, nameRect.x),
          y: top,
          width:
            Math.max(titleRect.x + titleRect.width, nameRect.x + nameRect.width) -
            Math.min(titleRect.x, nameRect.x),
          height: Math.max(titleRect.y + titleRect.height, nameRect.y + nameRect.height) - top,
        }
      : nameRect;
    const probe = regionSignature(await ctx.analyzer.crop(frame.info.id, both, 4096), 48, 8);
    // 그림 대조 1위가 바뀌었으면(다음 카드로 넘김) 글자 줄이 비슷해도 다시 읽는다
    if (
      lastName &&
      lastName.orbTop === orbTop &&
      signatureMaxDiff(probe, lastName.sig) <= NAME_SAME
    )
      return lastName.match;
    const name = await readLine(frame.info.id, nameRect, ctx);
    const title = titleRect ? await readLine(frame.info.id, titleRect, ctx) : null;
    const match =
      name.text || title?.text ? nameIndex.index.match(title?.text ?? null, name.text) : null;
    lastName = { sig: probe, orbTop, match };
    return match;
  }

  /** 글자로 정한 카드를 대표 후보로 올린다(byId 갱신) */
  const promote = (c: Candidate, id: string, count: number) => {
    const before = topId(c);
    c.hits.set(id, Math.max(c.hits.get(id) ?? 0, count));
    const after = topId(c);
    if (after !== before) {
      if (byId.get(before) === c) byId.delete(before);
      byId.set(after, c);
    }
  };

  async function detail(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<RecognitionEvent[]> {
    const { info } = frame;
    const layout = info.layout!;
    if (!layout.art) return [];
    const art = normRect(layout.art, info.area);
    // 멈춘 상세 화면은 다시 대조·판독하지 않는다(그림 칸 서명이 같으면 건너뜀). 실기기 APK 107: 상세 화면에서
    // 매 프레임 넓은 칸 ORB + 여러 줄 OCR을 다시 해 프레임당 1.3~1.5초가 걸렸다
    const sig = regionSignature(await ctx.analyzer.crop(info.id, art, 96), SIG_COLS, SIG_ROWS);
    // 우리 버블·패널이 그림 칸에 걸쳐 있으면(전체 화면 공유) 그 칸은 비교하지 않는다: 버블 애니메이션 때문에 서명이
    // 매 프레임 달라져 넓은 칸 ORB를 계속 다시 했다(APK 109~111 상세 1초대)
    const mask = occludedCells(art, info.occlusions);
    const diff = lastDetailSig ? maskedMaxDiff(sig, lastDetailSig, mask) : Infinity;
    // 같은 카드면(그림 칸 서명이 같으면) 화면이 잠깐 바뀌었다 돌아와도(넘김·오버레이 깜박임) 다시 하지 않는다
    // 실패한 화면(카드를 못 정함)도 같은 그림으로 최대 DETAIL_TRIES번까지는 다시 본다(전환 중 프레임·글자 흐림)
    if (diff <= DETAIL_SAME && (detailDone || detailTries >= DETAIL_TRIES)) return [];
    if (diff > DETAIL_SAME) detailTries = 0;
    detailTries++;
    lastDetailSig = sig;
    const t0 = Date.now();
    const groups = await ctx.analyzer.match(info.id, art, 'supports');
    const g = groups.sort((a, b) => b.hits[0]!.count - a.hits[0]!.count)[0];
    const orb = g?.hits ?? [];
    const t1 = Date.now();
    // 그림 대조가 확실하면(만점 이상, 2위의 두 배 이상) 글자를 읽지 않는다
    const sure = !!orb[0] && orb[0].count >= full && (orb[1]?.count ?? 0) * 2 <= orb[0].count;
    const text = sure ? null : await readDetailName(frame, ctx, orb[0]?.id ?? '');
    const decided = crossCheck(orb, text);
    ctx.debug?.(
      `UmaCapture detail groups=${groups.length} orb=${
        orb
          .slice(0, 3)
          .map((h) => `${h.id}:${h.count}`)
          .join(',') || '-'
      } ocr=${sure ? 'skip' : text ? 'read' : 'none'} text=${
        text?.id ?? (text?.character.length ? `char${text.character.length}` : '-')
      } score=${text ? text.score.toFixed(2) : '-'} pick=${decided?.id ?? '-'} src=${decided?.source ?? '-'} ms=${t1 - t0}/${Date.now() - t1} sigdiff=${Number.isFinite(diff) ? diff : '-'} masked=${mask.filter(Boolean).length}`,
    );
    detailDone = !!decided;
    if (!decided) return [];
    const c = byId.get(decided.id);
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
        byId.set(decided.id, n);
        all.push(n);
        return n;
      })());
    if (g) merge(cand, g);
    else cand.seen++;
    // 글자가 카드를 정했으면 확인된 것으로(만점), 캐릭터로 좁혔으면 그림 1위보다 하나 위로
    if (decided.source === 'both' || decided.source === 'text') promote(cand, decided.id, full);
    else if (decided.source === 'narrowed')
      promote(cand, decided.id, Math.max(...cand.hits.values()) + 1);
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
      // 스크롤 추정이 '멈춤'(dy≈0)인데 목록 그림이 크게 바뀌었으면 추정을 믿지 않고 새 구간으로 다시 대조한다.
      // (APK 111: 스크롤 뒤 dy=0·match=0으로 새 카드를 대조하지 않았다. 원인이 무엇이든 이 경우는 다시 본다)
      const listSig = regionSignature(await ctx.analyzer.crop(info.id, list, 64), 8, 24);
      const change = lastListSig ? signatureDiff(listSig, lastListSig) : 0;
      lastListSig = listSig;
      const stillButChanged =
        !!info.scroll?.ok && Math.abs(info.scroll.dy) < 1 && change > LIST_CHANGED;
      if (frame.kindChanged || !info.scroll || !info.scroll.ok || stillButChanged)
        newSegment(Math.max(8, tw * 0.45));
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
      const willMatch = gaps.length > 0 && (gapTotal >= th * 0.3 || covered.length === 0);
      // 목록 프레임 요약(스크롤 뒤 새 카드가 대조되지 않을 때 원인을 본다: 스크롤 추정·덜 본 높이·가림)
      ctx.debug?.(
        `UmaCapture list t=${target} seg=${segment} off=${Math.round(offset)} dy=${info.scroll ? Math.round(info.scroll.dy) : '-'} ok=${info.scroll ? (info.scroll.ok ? 1 : 0) : '-'} chg=${Math.round(change)}${stillButChanged ? '!' : ''} gap=${Math.round(gapTotal)} match=${willMatch ? 1 : 0} occl=${info.occlusions?.length ?? 0}`,
      );
      if (willMatch) {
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
          const skipped: Range[] = [];
          for (const g of groups) {
            const content = { x: g.x, y: g.y - list.y + offset };
            // 목록 끝 띠 아래(미해방 회색 카드 등)는 보유가 아니다
            if (stopAt !== null && content.y > stopAt) continue;
            const tileRect = { x: g.x - tw / 2, y: g.y - half, width: tw, height: th };
            // 앱 자신의 오버레이(버블·패널)가 카드를 많이(40% 넘게) 가리면 읽지 않고, 그 줄은 대조한 것으로 치지 않는다
            // (패널을 닫으면 다시 대조. APK 109: 덮인 채 '대조함'으로 남아 일시정지·재개 전까지 안 잡혔다).
            // 작은 버블이 조금 걸친 카드는 그대로 대조한다(그 카드가 영영 빠지지 않게)
            if (info.occlusions?.some((o) => overlapFraction(tileRect, o) > 0.4)) {
              skipped.push([content.y - half, content.y + half]);
              continue;
            }
            const full = tileRect.y >= list.y && tileRect.y + th <= list.y + list.height;
            const cand = await upsert(g, content, tileRect, info.id, ctx, full);
            touched.add(cand);
            if (ctx.debug) {
              // 서포트는 지금까지 모은 돌파 표도 붙인다: 같은 자리를 다시 읽으면 lb 줄이 나오지 않으므로
              // (진단을 켜기 전에 이미 표를 모은 카드, APK 106 "lb 줄 0개") 카드 줄에서 돌파 상태를 본다
              const lb = target === 'supports' ? limitBreakVote(cand.lbVotes) : null;
              ctx.debug(
                `UmaCapture card t=${target} id=${g.hits[0]!.id} inl=${g.hits[0]!.count} top=${topId(cand)} x=${Math.round(g.x)} y=${Math.round(g.y)} full=${full ? 1 : 0}${lb ? ` lb=${lb.conflict ? 'null' : lb.value} votes=${cand.lbVotes.map((x) => x ?? 'n').join(',') || '-'}` : ''}`,
              );
            }
          }
          let done: Range[] = [[lo + half, hi - half]];
          for (const sk of skipped) done = done.flatMap((r) => subtractRanges(r, [sk]));
          for (const r of done) covered = addRange(covered, r);
          if (skipped.length) ctx.debug?.(`UmaCapture occl t=${target} skipped=${skipped.length}`);
        }
      }
      // 점수가 낮은 카드(자동 선택 기준 미만)는 멈춘 화면에서 목록 안에 다 보일 때 그 카드 둘레만 다시 대조한다(최대 2번).
      // 점수는 프레임마다의 최대 inlier라, 한 프레임에서 낮게 나온 카드(실기기 하루 우라라 inl 8 → 29%)도
      // 다른 프레임(등장 애니메이션이 끝난 뒤·JPEG 잡음이 다른 프레임)에서 오를 수 있다. 다른 카드로 바꾸지는 않는다
      if (info.scroll?.ok && Math.abs(info.scroll.dy) < 1) {
        for (const c of all) {
          if (c.segment !== segment || (c.retries ?? 0) >= LOW_RETRIES) continue;
          const best = alternativesOf(c, full)[0];
          if (!best || best.score >= LOW_SCORE) continue;
          const top = list.y + (c.y - offset) - half;
          if (top < list.y || top + th > list.y + list.height) continue;
          c.retries = (c.retries ?? 0) + 1;
          const x0 = Math.max(list.x, Math.round(c.x - tw * 0.7));
          const y0 = Math.max(list.y, Math.round(top - th * 0.2));
          const x1 = Math.min(list.x + list.width, Math.round(c.x + tw * 0.7));
          const y1 = Math.min(list.y + list.height, Math.round(top + th * 1.2));
          const again = await ctx.analyzer.match(
            info.id,
            { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
            target,
          );
          const g = again.find((x) => x.hits.some((h) => h.id === best.id));
          const inl = g?.hits.find((h) => h.id === best.id)?.count ?? 0;
          if (inl > (c.hits.get(best.id) ?? 0)) {
            c.hits.set(best.id, inl);
            touched.add(c);
          }
          ctx.debug?.(
            `UmaCapture retry t=${target} id=${best.id} try=${c.retries} inl=${inl} best=${c.hits.get(best.id) ?? 0}`,
          );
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
          // 같은 줄 카드는 같은 높이: 줄마다 카드 아래 테두리(카드 폭 전체의 가로 경계)를 찾아 위치를 맞춘다.
          // 대조 중심 하나의 세로 오차(실기기 5~10px)가 6~8px 마름모를 벗어나게 하던 문제(APK 104 태블릿)
          await alignRowsToBottomEdge(ctx, info.id, arts, th, list);
          const reads = await ctx.analyzer.limitBreaks(info.id, arts, layout.limitBreak, 0.08);
          visible.forEach((c, i) => {
            // 오버레이(패널 흰 바탕)에 걸린 카드의 돌파는 표로 세지 않는다(APK 108: 패널을 읽어 marks=0000)
            const a = arts[i]!;
            const row = {
              x: a.x,
              y: a.y + a.height * 0.75,
              width: a.width,
              height: a.height * 0.3,
            };
            if (info.occlusions?.some((o) => overlaps(row, o))) return;
            // 같은 화면 자리를 다시 읽은 것은 한 표로(멈춘 화면에서 틀린 자리 하나가 7표가 되지 않게)
            const at = `${Math.round(arts[i]!.x)},${Math.round(arts[i]!.y)}`;
            if (c.lastVoteAt === at) return;
            c.lastVoteAt = at;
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
