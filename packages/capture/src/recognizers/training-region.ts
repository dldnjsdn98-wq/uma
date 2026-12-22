/** 육성 인식기 공용: 프로필 영역 자르기, 한 줄 OCR, 숫자 정리, 다시 읽기 기준 */
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  binarizeForOcr,
  binarizeWhitish,
  normRect,
  regionSignature,
  signatureMaxDiff,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { cleanOcrText } from './factor.ts';

/** 서명 칸 하나라도 이만큼 바뀌면 글자가 바뀐 것으로 본다(HUD 다시 읽기) */
export const CHANGED = 14;
/** 서명 평균 차이가 이보다 크면 다른 글자(같은 화면에서 다음 이벤트·다음 힌트) */
export const NEW_TEXT = 12;
/** 글자 표가 이만큼 같으면 그만 읽는다 */
export const AGREE = 2;
export const MAX_TEXT_READS = 5;

export const voteKey = (s: string) => s.replace(/\s+/g, '');

export function region(frame: AnalyzedFrame, name: string): Rect | null {
  const r = frame.info.layout?.regions?.[name];
  return r ? normRect(r, frame.info.area) : null;
}

/** 영역을 잘라 이진화해 한 줄 OCR. 서명도 같이 돌려준다 */
export async function readRegion(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  rect: Rect,
  opts: {
    numeric?: boolean;
    skipIf?: Uint8Array | null;
    /** 채도 높은 바탕 위 흰 글씨일 수 있음: 밝기 이진화와 흰빛 이진화를 둘 다 읽어 OCR 신뢰도가 높은 쪽 */
    white?: boolean;
  } = {},
): Promise<{ text: string | null; sig: Uint8Array; skipped: boolean }> {
  const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
  const sig = regionSignature(img);
  if (opts.skipIf && signatureMaxDiff(sig, opts.skipIf) <= CHANGED)
    return { text: null, sig, skipped: true };
  if (!ctx.ocr) return { text: null, sig, skipped: false };
  // 글자가 없는 평평한 영역(빈 선택지 칸 등)은 읽지 않는다(JPEG 잡음이 글자로 읽히지 않게)
  let lo = 255;
  let hi = 0;
  for (const v of sig) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (hi - lo < 12) return { text: null, sig, skipped: false };
  const read = async (bin: typeof img) => {
    const res = await ctx.ocr!.recognize(bin, { psm: 7, signal: ctx.signal });
    const conf = res.lines.length
      ? res.lines.reduce((sum, l) => sum + l.confidence, 0) / res.lines.length
      : 0;
    return { text: cleanOcrText(res.text), conf };
  };
  // 실기기 이벤트 제목·기분은 채도 높은 띠·단추 위 흰 글씨다: 밝기(Otsu) 이진화가 띠와 배경 장면을 가르면
  // 글자가 깨진다. 흰빛 이진화도 읽어 신뢰도가 높은 쪽(폴드 실측: 제목 3/3·기분 3/3)
  let best = await read(binarizeForOcr(img));
  if (opts.white) {
    const alt = await read(binarizeWhitish(img));
    if (alt.text && (!best.text || alt.conf > best.conf)) best = alt;
  }
  let text = best.text;
  if (opts.numeric) text = text.replace(/[^\dOolI|]/g, '');
  return { text: text || null, sig, skipped: false };
}

/**
 * 한 화면에서 여러 곳을 읽을 때 한 곳의 오류가 나머지 결과까지 버리지 않게 막는다(D68). 실패하면 null.
 * 인식이 멈춰서 난 오류는 그대로 올린다
 */
export async function attempt<T>(
  ctx: RecognizerContext,
  what: string,
  read: () => Promise<T>,
): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    if (ctx.signal.aborted) throw err;
    ctx.debug?.(`UmaCapture ${what} error=1`);
    return null;
  }
}

/** 숫자 OCR의 흔한 오인식: O→0, l·I·|→1 */
export const fixDigits = (s: string) => s.replace(/[oO]/g, '0').replace(/[lI|]/g, '1');

/** 사건 내용 비교용(시각 제외): 앞에 낸 것과 같으면 다시 내지 않는다 */
export const contentKey = (e: RecognitionEvent) => JSON.stringify({ ...e, at: 0 });

export const toNumber = (s: string | null, max = 9999): number | null => {
  if (!s) return null;
  const t = fixDigits(s).replace(/\D/g, '');
  if (!t) return null;
  const n = Number(t);
  return n <= max ? n : null;
};
