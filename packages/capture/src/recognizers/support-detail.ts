/**
 * 서포트 상세 화면(CAP-04): 그림 대조 + 칭호·이름 판독 교차 확인 + 돌파. 멈춘 화면은 그림 칸 서명으로 건너뛴다.
 */
import type { RecognitionEvent, ScreenLayout } from '@uma/schema/capture';
import {
  normRect,
  overlaps,
  regionSignature,
  type MatchHit,
  type MatchParams,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import type { CandidateStore } from './candidates.ts';
import { createDetailNameReader } from './detail-name.ts';
import { crossCheck } from './support-name.ts';

const SIG_COLS = 24;
const SIG_ROWS = 16;
/** 상세 화면 그림 칸 서명이 이만큼 안쪽이면 같은 화면으로 보고 건너뛴다 */
const DETAIL_SAME = 8;
/** 카드를 못 정한 상세 그림을 다시 보는 최대 횟수 */
const DETAIL_TRIES = 3;
/** 돌파 마름모를 기대 자리 둘레에서 찾는 여유(그림 폭·높이 비율) */
const LB_SLACK = 0.08;
/**
 * 먼저 해 보는 가벼운 대조의 특징점 수. 대조 시간은 특징점 수에 비례하는데 기본값은 작은 조각에서도 6,000개까지 뽑는다
 * (실기기 1.1~1.3초, APK 118). 크고 또렷한 상세 그림은 이만큼으로도 대개 확실하다
 */
const QUICK_FEATURES = { min: 2000, max: 2000, pxPerFeature: 220 };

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

/** 우리 버블·패널이 돌파 마름모 줄을 가렸는가(찾는 여유 LB_SLACK까지). 가린 줄은 창 바탕을 '꺼짐'으로 읽는다 */
function limitBreakHidden(
  art: Rect,
  spec: NonNullable<ScreenLayout['limitBreak']>,
  occ: readonly Rect[] | undefined,
): boolean {
  const rx = (spec.radius + LB_SLACK) * art.width;
  const ry = spec.radius * art.width + LB_SLACK * art.height;
  const row = {
    x: art.x + spec.first[0] * art.width - rx,
    y: art.y + spec.first[1] * art.height - ry,
    width: ((spec.count ?? 4) - 1) * spec.step * art.width + 2 * rx,
    height: 2 * ry,
  };
  return !!occ?.some((o) => overlaps(row, o));
}

/** 가린 칸을 뺀 서명 최대 차이(길이가 다르면 255) */
function maskedMaxDiff(a: Uint8Array, b: Uint8Array, mask: readonly boolean[]): number {
  if (a.length !== b.length) return 255;
  let m = 0;
  for (let i = 0; i < a.length; i++) if (!mask[i]) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

/** 새로 볼 그림 칸: 서명, 앞 화면과의 차이와 가린 칸 수(진단용) */
interface ArtView {
  sig: Uint8Array;
  diff: number;
  masked: number;
}

export function createSupportDetailReader(store: CandidateStore): ScreenRecognizer['recognize'] {
  const readName = createDetailNameReader();
  /** 마지막으로 처리한 상세 화면의 그림 칸 서명 */
  let lastSig: Uint8Array | null = null;
  /** 마지막 상세 그림에서 카드를 정했는지, 같은 그림으로 몇 번 보았는지 */
  let done = false;
  let tries = 0;
  /** 카드는 정했지만 돌파 줄이 우리 창에 가려 읽지 못했다: 치우면 같은 그림이라도 다시 읽는다 */
  let lbMissed = false;

  /**
   * 멈춘 상세 화면은 다시 대조·판독하지 않는다(그림 칸 서명이 같으면 건너뜀). 실기기 APK 107: 상세 화면에서
   * 매 프레임 넓은 칸 ORB + 여러 줄 OCR을 다시 해 프레임당 1.3~1.5초가 걸렸다. 새로 볼 화면이면 진단용 서명 차이를
   * 돌려주고, 건너뛸 화면이면 null. 본 것으로 기억하는 일은 읽기가 끝난 뒤 settle이 한다
   */
  async function checkArt(
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    art: Rect,
  ): Promise<ArtView | null> {
    const { info } = frame;
    const sig = regionSignature(await ctx.analyzer.crop(info.id, art, 96), SIG_COLS, SIG_ROWS);
    // 우리 버블·패널이 그림 칸에 걸쳐 있으면(전체 화면 공유) 그 칸은 비교하지 않는다: 버블 애니메이션 때문에 서명이
    // 매 프레임 달라져 넓은 칸 ORB를 계속 다시 했다(APK 109~111 상세 1초대)
    const mask = occludedCells(art, info.occlusions);
    const diff = lastSig ? maskedMaxDiff(sig, lastSig, mask) : Infinity;
    // 같은 카드면(그림 칸 서명이 같으면) 화면이 잠깐 바뀌었다 돌아와도(넘김·오버레이 깜박임) 다시 하지 않는다
    // 실패한 화면(카드를 못 정함)도 같은 그림으로 최대 DETAIL_TRIES번까지는 다시 본다(전환 중 프레임·글자 흐림)
    const lb = info.layout?.limitBreak;
    const lbShown = lbMissed && !!lb && !limitBreakHidden(art, lb, info.occlusions);
    if (diff <= DETAIL_SAME && !lbShown && (done || tries >= DETAIL_TRIES)) return null;
    return { sig, diff, masked: mask.filter(Boolean).length };
  }

  /** 읽기가 끝난 화면을 기억한다. 대조나 글자 인식이 실패하면 부르지 않아 다음 프레임에서 다시 읽는다(D79) */
  const settle = (seen: ArtView, decided: boolean, lbHidden = false) => {
    lbMissed = lbHidden;
    tries = seen.diff > DETAIL_SAME ? 1 : tries + 1;
    lastSig = seen.sig;
    done = decided;
  };

  /** 그림 대조가 확실한가(만점 이상, 2위의 두 배 이상). 그러면 글자를 읽지 않는다 */
  const isSure = (orb: readonly MatchHit[]) =>
    !!orb[0] && orb[0].count >= store.full && (orb[1]?.count ?? 0) * 2 <= orb[0].count;

  /** 그림 대조와 글자 판독으로 카드를 정한다 */
  async function identify(frame: AnalyzedFrame, ctx: RecognizerContext, art: Rect, seen: ArtView) {
    const t0 = Date.now();
    const match = async (params?: Partial<MatchParams>) => {
      const found = await ctx.analyzer.match(frame.info.id, art, 'supports', params);
      const best = found.sort((a, b) => b.hits[0]!.count - a.hits[0]!.count)[0];
      return { groups: found, group: best, orb: best?.hits ?? [] };
    };
    // 가벼운 대조로 확실하지 않으면 전부 뽑아 다시 본다(글자와 견줄 후보는 이 결과를 쓴다)
    const quick = await match({ featureBudget: QUICK_FEATURES });
    const full = isSure(quick.orb) ? null : await match();
    const { groups, group, orb } = full ?? quick;
    const t1 = Date.now();
    const sure = isSure(orb);
    const text = sure ? null : await readName(frame, ctx, orb[0]?.id ?? '');
    const decided = crossCheck(orb, text);
    ctx.debug?.(
      `UmaCapture detail pass=${full ? 2 : 1} groups=${groups.length} orb=${
        orb
          .slice(0, 3)
          .map((h) => `${h.id}:${h.count}`)
          .join(',') || '-'
      } ocr=${sure ? 'skip' : text ? 'read' : 'none'} text=${
        text?.id ?? (text?.character.length ? `char${text.character.length}` : '-')
      } score=${text ? text.score.toFixed(2) : '-'} pick=${decided?.id ?? '-'} src=${decided?.source ?? '-'} ms=${t1 - t0}/${Date.now() - t1} sigdiff=${Number.isFinite(seen.diff) ? seen.diff : '-'} masked=${seen.masked}`,
    );
    return { decided, group };
  }

  return async (frame, ctx) => {
    const { info } = frame;
    const layout = info.layout;
    if (!layout?.art) return [];
    const art = normRect(layout.art, info.area);
    const seen = await checkArt(frame, ctx, art);
    if (!seen) return [];
    const { decided, group } = await identify(frame, ctx, art, seen);
    if (!decided) {
      settle(seen, false);
      return [];
    }
    const c = store.byTopId(decided.id) ?? (await store.add(decided.id, art, info.id, ctx));
    if (group) store.merge(c, group);
    else c.seen++;
    // 글자가 카드를 정했으면 확인된 것으로(만점), 캐릭터로 좁혔으면 그림 1위보다 하나 위로
    if (decided.source === 'both' || decided.source === 'text')
      // 그림 1위가 만점을 넘었어도 그보다 위로(D308)
      store.promote(
        c,
        decided.id,
        Math.max(store.full, ...[...c.hits].map(([id, n]) => (id === decided.id ? 0 : n + 1))),
      );
    else if (decided.source === 'narrowed')
      store.promote(c, decided.id, Math.max(...c.hits.values()) + 1);
    const lb = layout.limitBreak;
    const lbHidden = !!lb && limitBreakHidden(art, lb, info.occlusions);
    if (lb && !lbHidden) {
      const [read] = await ctx.analyzer.limitBreaks(info.id, [art], lb, LB_SLACK);
      // 상세 화면은 크고 또렷하므로 두 표
      if (read && read.value !== null) store.vote(c, read.value, 2);
    }
    settle(seen, true, lbHidden);
    const out: RecognitionEvent[] = [];
    store.emitIfChanged(c, frame.at, out);
    return out;
  };
}
