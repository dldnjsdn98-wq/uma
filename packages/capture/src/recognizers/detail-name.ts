/**
 * 서포트 상세 화면의 칭호·이름 판독 → 도감 대조(CAP-04). 같은 카드를 보고 있으면(글자 영역 서명과 그림 대조
 * 1위가 같으면) 지난 판독을 쓰고 OCR을 다시 하지 않는다.
 */
import type { NormRect } from '@uma/schema/capture';
import {
  binarizeForOcr,
  binarizeWhitish,
  normRect,
  regionSignature,
  signatureMaxDiff,
  type OcrEngine,
  type Rect,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { cleanOcrText } from './factor.ts';
import {
  createSupportNameIndex,
  type NameMatch,
  type SupportName,
  type SupportNameIndex,
} from './support-name.ts';

/** 상세 화면 이름 줄 서명이 이만큼 안쪽이면 같은 카드로 보고 다시 읽지 않는다 */
const NAME_SAME = 10;

/** 두 사각형을 모두 담는 사각형 */
function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** 영역 하나를 한 줄 OCR(밝기 이진화와 흰빛 이진화 중 신뢰도 높은 쪽). 글자 없는 평평한 영역은 null */
async function readLine(
  frameId: number,
  rect: Rect,
  ctx: RecognizerContext,
  ocr: OcrEngine,
): Promise<string | null> {
  const img = await ctx.analyzer.crop(frameId, rect, 4096);
  let lo = 255;
  let hi = 0;
  for (const v of regionSignature(img)) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (hi - lo < 12) return null;
  let best: { text: string; conf: number } | null = null;
  for (const bin of [binarizeForOcr(img), binarizeWhitish(img)]) {
    const res = await ocr.recognize(bin, { psm: 7, signal: ctx.signal });
    const conf = res.lines.length
      ? res.lines.reduce((sum, l) => sum + l.confidence, 0) / res.lines.length
      : 0;
    const text = cleanOcrText(res.text);
    if (text && (!best || conf > best.conf)) best = { text, conf };
  }
  return best?.text ?? null;
}

export interface DetailNameReader {
  /** 읽을 수 없으면(OCR·도감·이름 영역 없음, 글자 없음) null. orbTop은 그림 대조 1위 id */
  read(frame: AnalyzedFrame, ctx: RecognizerContext, orbTop: string): Promise<NameMatch | null>;
}

export function createDetailNameReader(): DetailNameReader {
  /** 도감 색인(옵션 배열이 바뀌면 다시 만든다) */
  let nameIndex: { src: readonly SupportName[]; index: SupportNameIndex } | null = null;
  /** 마지막 판독 */
  let last: { sig: Uint8Array; orbTop: string; match: NameMatch | null } | null = null;

  const indexOf = (list: readonly SupportName[]) => {
    if (nameIndex?.src !== list) nameIndex = { src: list, index: createSupportNameIndex(list) };
    return nameIndex.index;
  };

  /** 글자 영역 서명이 같고 그림 대조 1위도 그대로면(다음 카드로 넘기지 않았으면) 지난 판독, 아니면 새로 읽는다 */
  async function cached(
    sig: Uint8Array,
    orbTop: string,
    readNew: () => Promise<NameMatch | null>,
  ): Promise<NameMatch | null> {
    if (last && last.orbTop === orbTop && signatureMaxDiff(sig, last.sig) <= NAME_SAME)
      return last.match;
    const match = await readNew();
    last = { sig, orbTop, match };
    return match;
  }

  /** 실기기 위치를 아직 모르는 화면: 칭호·이름이 있을 넓은 칸을 여러 줄로 읽고 줄마다 맞춰 본다 */
  async function readBlock(
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    ocr: OcrEngine,
    index: SupportNameIndex,
    orbTop: string,
    block: NormRect,
  ): Promise<NameMatch | null> {
    const rect = normRect(block, frame.info.area);
    const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
    return cached(regionSignature(img, 48, 8), orbTop, async () => {
      // 대화상자 본문은 밝은 바탕 위 어두운 글씨(실측 우마무스메 상세): 밝기 이진화, 줄 2~3개 높이
      const res = await ocr.recognize(binarizeForOcr(img, 144), { psm: 6, signal: ctx.signal });
      const lines = res.lines.map((l) => cleanOcrText(l.text)).filter(Boolean);
      return lines.length ? index.matchLines(lines) : null;
    });
  }

  /** 이름 줄(과 칭호 줄)의 위치를 아는 화면 */
  async function readLines(
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    ocr: OcrEngine,
    index: SupportNameIndex,
    orbTop: string,
    at: { name: NormRect; title: NormRect | undefined },
  ): Promise<NameMatch | null> {
    const { id, area } = frame.info;
    const nameRect = normRect(at.name, area);
    const titleRect = at.title ? normRect(at.title, area) : null;
    // 서명은 칭호~이름 줄 전체로 본다. 이름 줄만 보면 같은 캐릭터의 다른 의상(이름이 같다)을 같은 카드로 착각한다
    const both = titleRect ? union(titleRect, nameRect) : nameRect;
    const sig = regionSignature(await ctx.analyzer.crop(id, both, 4096), 48, 8);
    return cached(sig, orbTop, async () => {
      const name = await readLine(id, nameRect, ctx, ocr);
      const title = titleRect ? await readLine(id, titleRect, ctx, ocr) : null;
      return name || title ? index.match(title, name) : null;
    });
  }

  return {
    async read(frame, ctx, orbTop) {
      const { ocr } = ctx;
      const list = ctx.options.supportNames;
      const regions = frame.info.layout?.regions;
      if (!ocr || !list?.length) return null;
      if (regions?.name)
        return readLines(frame, ctx, ocr, indexOf(list), orbTop, {
          name: regions.name,
          title: regions.title,
        });
      if (regions?.nameBlock)
        return readBlock(frame, ctx, ocr, indexOf(list), orbTop, regions.nameBlock);
      return null;
    },
  };
}
