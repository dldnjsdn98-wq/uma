/**
 * 인자 상세(계승 탭)에서 누구의 인자인지 알려 주는 것 읽기: 초록 '인자' 띠, 위쪽 패널과 목록 안의 초상.
 * 자리는 모두 목록 폭 대비이고, 태블릿·폴드(접음·펼침) 캡처 6장으로 쟀다.
 */
import { regionSignature, signatureDiff, type Rect, type RgbaImage } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { attempt, covered } from './training-region.ts';

/** 줄 간격 */
export const FACTOR_PITCH = 0.108;
/** 위쪽 패널의 초상(목록 왼쪽 위 기준). 스크롤해도 늘 보인다 */
const OWNER = { x: -0.14, y: -1.03, width: 0.31, height: 0.34 };
/** 목록 안의 초상(그 사람의 첫 줄 가운데 기준) */
const PORTRAIT = { x: -0.2, y: -0.07, width: 0.2, height: 0.21 };
/** 초록 띠를 찾는 자리(목록 위 끝 기준)와, 띠 밑에서 첫 줄 가운데까지 */
const HEADER = { y: -0.13, height: 0.25, minRow: 0.7, toFirst: 0.08 };
/** 초상을 이 폭까지 키워 대조한다 */
const MATCH_WIDTH = 300;
/** 초상으로 카드를 정하는 일치 수와 2위와의 배수. 맞는 카드는 56~109개였고 2위는 없었다 */
const SURE = { inliers: 30, ratio: 2 };
/** 못 알아본 초상을 다시 보는 횟수 */
export const PORTRAIT_TRIES = 3;
/** 위쪽 초상이 이만큼 바뀌면 다른 개체를 열었다 */
const OWNER_CHANGED = 12;

const place = (list: Rect, r: Rect): Rect => ({
  x: list.x + r.x * list.width,
  y: list.y + r.y * list.width,
  width: r.width * list.width,
  height: r.height * list.width,
});

/** 위쪽 패널의 초상 자리(프레임 좌표) */
export const ownerRect = (list: Rect): Rect => place(list, OWNER);

/** 폭의 대부분이 초록인 줄이 이어진 띠의 아래 끝(그림의 세로 비율). 없으면 null */
export function greenBandEnd({ data, width, height }: RgbaImage): number | null {
  let end: number | null = null;
  let rows = 0;
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      if (g > 170 && g > r + 40 && g > b + 90) n++;
    }
    if (n < width * HEADER.minRow) continue;
    rows++;
    end = (y + 1) / height;
  }
  return rows >= 3 ? end : null;
}

/** '인자' 띠가 보이면 그 아래 첫 줄(파란 인자)의 가운데 y(프레임 좌표) */
export async function selfStart(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  list: Rect,
): Promise<number | null> {
  const r = place(list, { x: 0, y: HEADER.y, width: 1, height: HEADER.height });
  if (covered(frame, r)) return null;
  const end = greenBandEnd(await ctx.analyzer.crop(frame.info.id, r, 4096));
  return end === null ? null : r.y + end * r.height + HEADER.toFirst * list.width;
}

/** 초상이 어느 카드인지. 확실하지 않으면 null */
async function readPortrait(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  rect: Rect,
): Promise<string | null> {
  const groups = await attempt(ctx, 'factor portrait', () =>
    ctx.analyzer.match(frame.info.id, rect, 'cards', { minWidth: MATCH_WIDTH }),
  );
  const best = new Map<string, number>();
  for (const g of groups ?? [])
    for (const h of g.hits) best.set(h.id, Math.max(best.get(h.id) ?? 0, h.count));
  const [top, next] = [...best].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= SURE.inliers && top[1] >= (next?.[1] ?? 0) * SURE.ratio ? top[0] : null;
}

/** 목록 안의 초상. 다 보이지 않거나 우리 창이 덮었으면 undefined(횟수로 세지 않는다) */
export async function startPortrait(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  list: Rect,
  firstLine: number,
): Promise<string | null | undefined> {
  const r = place({ ...list, y: firstLine }, PORTRAIT);
  if (r.y < list.y || r.y + r.height > list.y + list.height || covered(frame, r)) return undefined;
  return readPortrait(frame, ctx, r);
}

/** 위쪽 패널의 초상 지켜보기 */
export function createOwnerWatch() {
  let sig: Uint8Array | null = null;
  let tries = 0;
  let cardId: string | null = null;
  /** 이 프레임에서 초상을 봤는지 */
  let seen = false;
  /** 지금까지 본 초상의 수. 다른 화면에 다녀온 뒤에는 같은 초상도 다시 센다 */
  let portrait = 0;
  return {
    /** 이 프레임의 초상으로 아는 카드(모르면 null). 가려서 초상을 못 봤으면 undefined: 앞 개체의 것일 수 있다(D405) */
    get cardId(): string | null | undefined {
      return seen ? cardId : undefined;
    },
    /** 이 프레임에서 본 초상의 번호. 못 봤으면 null */
    get portrait(): number | null {
      return seen ? portrait : null;
    },
    /** 다른 개체를 열었으면 true */
    async look(frame: AnalyzedFrame, ctx: RecognizerContext, list: Rect): Promise<boolean> {
      seen = false;
      // 다른 화면에 다녀왔으면 다른 개체일 수 있다
      if (frame.kindChanged) {
        sig = null;
        tries = 0;
        cardId = null;
      }
      const r = ownerRect(list);
      if (r.y < 0 || covered(frame, r)) return false;
      // 여기서 난 오류로 스크롤 추적까지 놓치지 않는다
      const img = await attempt(ctx, 'factor owner', () =>
        ctx.analyzer.crop(frame.info.id, r, 200),
      );
      if (!img) return false;
      seen = true;
      const now = regionSignature(img);
      const changed = !!sig && signatureDiff(now, sig) > OWNER_CHANGED;
      if (!sig || changed) {
        sig = now;
        portrait++;
        tries = 0;
        cardId = null;
      }
      if (!cardId && tries < PORTRAIT_TRIES) {
        tries++;
        cardId = await readPortrait(frame, ctx, r);
      }
      return changed;
    },
  };
}
