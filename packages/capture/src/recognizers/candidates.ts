/**
 * 보유 인식 후보(말·서포트 공통): 대조 점수, 돌파 표, 대표 id 색인, 바뀐 후보만 사건으로 내기.
 * 목록(card-list.ts)과 상세 화면(support-detail.ts)이 한 저장소를 함께 써서 같은 카드를 한 후보로 합친다.
 */
import type { CandidateAlternative, RecognitionEvent, RgbaPixels } from '@uma/schema/capture';
import { majorityVote, type CandidateGroup, type Rect } from '@uma/vision';
import type { RecognizerContext } from '../registry.ts';

export type OwnershipTarget = 'cards' | 'supports';
type LB = 0 | 1 | 2 | 3 | 4;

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

export interface Candidate {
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

/** 후보 하나가 모으는 돌파 표 상한 */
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

/** 후보의 자리(목록 좌표) */
type CandidatePlace = Pick<Candidate, 'x' | 'y' | 'segment' | 'placedAt' | 'placedFull'>;
/** 상세 화면에서 만든 후보: 아직 목록 자리가 없다 */
const OFF_LIST: CandidatePlace = { x: -1, y: -1, segment: -1, placedAt: 0, placedFull: true };

export interface CandidateStore {
  readonly target: OwnershipTarget;
  /** 만점 inlier(대상마다 다르다) */
  readonly full: number;
  /** 찾은 순서 */
  readonly all: readonly Candidate[];
  topId(c: Candidate): string;
  /** 대표 id가 이 id인 후보 */
  byTopId(id: string): Candidate | undefined;
  /** 새 후보(대조 결과는 merge로 넣는다). 썸네일은 thumbRect에서 자르고, 못 자르면 없이. 자리가 없으면 목록 밖 */
  add(
    id: string,
    thumbRect: Rect,
    frameId: number,
    ctx: RecognizerContext,
    place?: CandidatePlace,
  ): Promise<Candidate>;
  /** 대조 결과를 후보에 합친다(id마다 최대 inlier) */
  merge(c: Candidate, g: CandidateGroup): void;
  /** id의 inlier를 count까지 올린다(글자로 정한 카드를 대표로 올리거나, 다시 대조해 더 높게 나왔을 때) */
  promote(c: Candidate, id: string, count: number): void;
  /** 돌파 표를 times번 넣는다. 상한을 넘으면 오래된 표부터 버린다 */
  vote(c: Candidate, value: LB | null, times?: number): void;
  /** 돌파 표가 상한까지 찼는가 */
  votesFull(c: Candidate): boolean;
  /** 바뀐 후보만 사건으로 */
  emitIfChanged(c: Candidate, at: number, out: RecognitionEvent[]): void;
}

export function createCandidateStore(target: OwnershipTarget): CandidateStore {
  const full = target === 'cards' ? CARD_FULL_INLIERS : 40;
  const byId = new Map<string, Candidate>();
  const all: Candidate[] = [];
  let nextKey = 0;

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

  return {
    target,
    full,
    all,
    topId,
    byTopId: (id) => byId.get(id),
    async add(id, thumbRect, frameId, ctx, place = OFF_LIST) {
      const c: Candidate = {
        key: `${target}:${nextKey++}`,
        hits: new Map(),
        seen: 0,
        lbVotes: [],
        lastEmitted: '',
        ...place,
      };
      try {
        c.thumb = await ctx.analyzer.crop(frameId, thumbRect, 72);
      } catch {
        /* 썸네일 없이 */
      }
      byId.set(id, c);
      all.push(c);
      return c;
    },
    merge(c, g) {
      const before = topId(c);
      for (const h of g.hits) c.hits.set(h.id, Math.max(c.hits.get(h.id) ?? 0, h.count));
      c.seen++;
      const after = topId(c);
      if (after !== before) {
        if (byId.get(before) === c) byId.delete(before);
        // 이미 그 id를 대표로 가진 다른 후보가 있으면 그 후보를 남긴다
        if (!byId.has(after)) byId.set(after, c);
      }
    },
    promote(c, id, count) {
      const before = topId(c);
      c.hits.set(id, Math.max(c.hits.get(id) ?? 0, count));
      const after = topId(c);
      if (after !== before) {
        if (byId.get(before) === c) byId.delete(before);
        byId.set(after, c);
      }
    },
    vote(c, value, times = 1) {
      for (let i = 0; i < times; i++) c.lbVotes.push(value);
      while (c.lbVotes.length > MAX_LB_VOTES) c.lbVotes.shift();
    },
    votesFull: (c) => c.lbVotes.length >= MAX_LB_VOTES,
    emitIfChanged(c, at, out) {
      const lb = limitBreakVote(c.lbVotes);
      const sig = `${alternativesOf(c, full)
        .map((a) => `${a.id}:${a.count}`)
        .join(',')}|${lb.value}:${lb.votes}:${lb.conflict}|${c.seen}`;
      if (sig === c.lastEmitted) return;
      c.lastEmitted = sig;
      out.push(toEvent(c, at));
    },
  };
}
