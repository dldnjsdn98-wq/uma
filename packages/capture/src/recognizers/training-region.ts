/** 육성 인식기 공용: 프로필 영역 자르기, 한 줄 OCR, 숫자 정리, 다시 읽기 기준 */
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  binarizeForOcr,
  binarizeWhitish,
  inkOnGreenBand,
  normRect,
  regionSignature,
  signatureMaxDiff,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';

/** 서명 칸 하나라도 이만큼 바뀌면 글자가 바뀐 것으로 본다(HUD 다시 읽기) */
export const CHANGED = 14;
/** 서명 평균 차이가 이보다 크면 다른 글자(같은 화면에서 다음 이벤트·다음 힌트) */
export const NEW_TEXT = 12;
/** 글자 표가 이만큼 같으면 그만 읽는다 */
export const AGREE = 2;
export const MAX_TEXT_READS = 5;

/** OCR 원문 정리: 앞뒤 공백, 줄바꿈, 흔한 잡음 기호 */
export const cleanOcrText = (s: string): string =>
  s
    .replace(/[\r\n]+/g, ' ')
    .replace(/[|_~`'"“”‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const voteKey = (s: string) => s.replace(/\s+/g, '');

export function region(frame: AnalyzedFrame, name: string): Rect | null {
  const r = frame.info.layout?.regions?.[name];
  return r ? normRect(r, frame.info.area) : null;
}

/** 숫자 칸: 조금만 덮여도 자릿수를 잃는다(모서리가 스치는 것은 봐준다) */
export const COVER_CELL = 0.05;
/** 넓은 글자 줄(이벤트 제목·선택지·힌트 문구): 끝에 걸친 버블 하나로는 글자가 가려지지 않는다 */
export const COVER_LINE = 0.2;

/** 우리 오버레이(버블·패널)가 이 자리를 max보다 많이 덮었는지. 그러면 읽지 않는다(D85) */
export const coveredBy = (
  occlusions: readonly Rect[] | undefined,
  rect: Rect,
  max = COVER_CELL,
): boolean =>
  !!occlusions?.some((o) => {
    const w = Math.min(rect.x + rect.width, o.x + o.width) - Math.max(rect.x, o.x);
    const h = Math.min(rect.y + rect.height, o.y + o.height) - Math.max(rect.y, o.y);
    return w > 0 && h > 0 && w * h > rect.width * rect.height * max;
  });
export const covered = (frame: AnalyzedFrame, rect: Rect, max = COVER_CELL): boolean =>
  coveredBy(frame.info.occlusions, rect, max);

/**
 * 자른 그림에서 우리 오버레이 자리를 흰색으로 지운다(그림을 고친다). 결과 창처럼 넓어서 건너뛸 수 없는 자리에 쓴다:
 * 패널 글자를 게임 글자로 읽지 않고, 패널 내용이 바뀐 것을 화면이 바뀐 것으로 보지 않는다
 */
export function eraseCovered(frame: AnalyzedFrame, img: RgbaImage, rect: Rect): void {
  const kx = img.width / rect.width;
  const ky = img.height / rect.height;
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  for (const o of frame.info.occlusions ?? []) {
    const x0 = clamp(Math.floor((o.x - rect.x) * kx), img.width);
    const x1 = clamp(Math.ceil((o.x + o.width - rect.x) * kx), img.width);
    const y0 = clamp(Math.floor((o.y - rect.y) * ky), img.height);
    const y1 = clamp(Math.ceil((o.y + o.height - rect.y) * ky), img.height);
    if (x1 <= x0) continue;
    for (let y = y0; y < y1; y++)
      img.data.fill(255, (y * img.width + x0) * 4, (y * img.width + x1) * 4);
  }
}

/** 글자가 없는 평평한 영역(빈 선택지 칸 등)인가 */
export function isFlat(sig: Uint8Array): boolean {
  let lo = 255;
  let hi = 0;
  for (const v of sig) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return hi - lo < 12;
}

/** 이름 부분: 힌트 문장이면 "…의 힌트"의 앞이나 "힌트 Lv UP: …"의 뒤 */
const namePart = (text: string): string => {
  const up = /힌트.*?U\s*P\s*[:：]?(.*?)(?:\+\s*\d)?\s*$/.exec(text);
  return up ? up[1]! : text.split(/의?\s*힌트/)[0]!;
};
const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;
/** 한국어 데이터는 영문을 숫자·기호·낱자로 읽는다('Queen' → '006610'). 한국어 이름에는 이런 글자가 둘 이상 들지 않는다 */
const FOREIGN = /[0-9A-Za-z\\/<>[\]{}=&%$#@ㄱ-ㅎㅏ-ㅣ]/g;
const LATIN_MIN = 3;

/**
 * 스킬 이름에 영문이 든 것 같으면 영어까지 켜서 한 번 더 읽는다(D354). 처음부터 켜면 한국어 이름이 나빠지므로, 읽은 이름이
 * 영문을 잘못 읽은 모양일 때만 다시 읽고 영문이 정말 나왔을 때만 바꾼다. 힌트 문장이면 '힌트'가 남아 있어야 한다.
 * 영어 데이터를 못 불러오면 처음 읽은 것을 쓴다
 */
export async function withLatin(
  ctx: RecognizerContext,
  text: string,
  again: (lang: 'kor+eng') => Promise<string>,
): Promise<string> {
  if (ctx.ocr?.anyLang || count(namePart(text), FOREIGN) < 2) return text;
  const both = await attempt(ctx, 'ocr latin', () => again('kor+eng'));
  if (!both || count(namePart(both), /[A-Za-z]/g) < LATIN_MIN) return text;
  return text.includes('힌트') && !both.includes('힌트') ? text : both;
}

/** 게임 화면의 가운데 9:16 열. 넓은 화면에서는 가운데에 붙는 단추와 창이 이 안에 있다 */
export function gameColumn(area: Rect): { x: number; width: number } {
  const width = Math.min(area.width, (area.height * 9) / 16);
  return { x: area.x + (area.width - width) / 2, width };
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
    /** 스킬 이름: 영문 이름일 수 있다(`withLatin`) */
    latin?: boolean;
  } = {},
): Promise<{ text: string | null; sig: Uint8Array; skipped: boolean }> {
  const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
  const sig = regionSignature(img);
  if (opts.skipIf && signatureMaxDiff(sig, opts.skipIf) <= CHANGED)
    return { text: null, sig, skipped: true };
  if (!ctx.ocr) return { text: null, sig, skipped: false };
  // 평평한 영역은 읽지 않는다(JPEG 잡음이 글자로 읽히지 않게)
  if (isFlat(sig)) return { text: null, sig, skipped: false };
  const read = async (bin: typeof img, lang?: 'kor+eng') => {
    const res = await ctx.ocr!.recognize(bin, {
      psm: 7,
      signal: ctx.signal,
      ...(lang ? { lang } : {}),
    });
    const conf = res.lines.length
      ? res.lines.reduce((sum, l) => sum + l.confidence, 0) / res.lines.length
      : 0;
    return { text: cleanOcrText(res.text), conf };
  };
  // 실기기 이벤트 제목·기분은 채도 높은 띠·단추 위 흰 글씨다: 밝기(Otsu) 이진화가 띠와 배경 장면을 가르면
  // 글자가 깨진다. 흰빛 이진화도 읽어 신뢰도가 높은 쪽(폴드 실측: 제목 3/3·기분 3/3)
  // 연두 띠는 둘 다 획이 끊겨서 따로 읽는다(D165). 못 읽으면 다른 띠처럼 읽는다
  const green = opts.white ? inkOnGreenBand(img) : null;
  let best = green ? await read(green) : { text: '', conf: 0 };
  const onGreen = !!best.text;
  if (!onGreen) best = await read(binarizeForOcr(img));
  if (opts.white && !onGreen) {
    const alt = await read(binarizeWhitish(img));
    if (alt.text && (!best.text || alt.conf > best.conf)) best = alt;
  }
  let text = best.text;
  if (opts.latin)
    text = await withLatin(ctx, text, async (lang) => (await read(binarizeForOcr(img), lang)).text);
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

/**
 * 이어서 같은지 견줄 때 함께 보는 표: 화면에 뜬 `+0`인 칸. 표시가 없는 0과 값은 같아도 다른 것이라, 한 번만 보인 것으로 상한을
 * 정하지 않는다(D496)
 */
export const shownZeros = (total: readonly (number | null)[], shown: readonly boolean[]) =>
  total.map((v, i) => v === 0 && shown[i]!);
