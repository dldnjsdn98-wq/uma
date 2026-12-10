/**
 * 인자 목록 사진 인식(FAC-03). 자른 RGBA 사진(여러 장이면 이어 붙인 한 장)을 받아 인자 행 후보를 낸다.
 * 결과는 모두 확인 전(reviewed=false)이고 이름은 사전 후보로만 보정한다(호출하는 쪽에서 suggestFactorName).
 *
 * 방식(현행 규칙):
 * - 카드 방식(2열이고 별 줄 3개 이상): 별 줄 위 이름 칸을 잘라 이진화한다. 현행은 칸마다 OCR을 따로 불렀지만,
 *   여기서는 이름 칸을 세로로 쌓아 한 번에 읽고(PSM 6), 줄을 칸에 맞춘다. 비는 칸만 따로 읽는다(PSM 7).
 *   별 수는 별 줄의 금색 열 묶음, 분류 후보는 카드 바탕색.
 * - 블록 방식(1열이거나 별 줄 1~2개): 금색 별을 가리고 PSM 11로 줄을 읽은 뒤, 줄 끝 별 표기와 금색 성분을 맞춘다.
 *   둘이 다르면 별 수를 비우고 충돌로 둔다.
 */
import { cropRgba, type OcrEngine, type RgbaImage } from '@uma/vision';
import type { FactorEntry } from '@uma/schema/factors';
import { splitStars } from '@uma/domain/factors';
import {
  countGoldStars,
  countStripStars,
  detectFactorColor,
  isSaturated,
  maskGold,
  namePixels,
  padScale,
  pixel,
  starBands,
} from './pixels.ts';

export type RecognizedRow = Omit<FactorEntry, 'id'>;

export interface RecognizeOptions {
  columns: 1 | 2;
  ocr: OcrEngine;
  signal?: AbortSignal;
  /** 진행(끝낸 칸 수 / 전체 칸 수) */
  onProgress?: (done: number, total: number) => void;
}

export interface RecognizeResult {
  rows: RecognizedRow[];
  /** 인식 원문(상세 보기용) */
  raw: string[];
  /** 별 줄을 찾지 못한 칸 수(습득 스킬 화면 등) */
  skipped: number;
}

export class RecognizeError extends Error {
  constructor(public code: 'no-stars' | 'aborted') {
    super(code);
  }
}

/** 이름 같은 줄: 한글이 있거나 라틴 글자 3개 이상이고, 숫자·기호가 절반을 넘지 않는다(별 테두리 잡음 제외) */
export function isNameLike(text: string): boolean {
  const t = text.replace(/\s/g, '');
  if (!t) return false;
  const hangul = (t.match(/[가-힣]/g) ?? []).length;
  const latin = (t.match(/[A-Za-z]/g) ?? []).length;
  if (hangul === 0 && latin < 3) return false;
  return (hangul + latin) / [...t].length >= 0.5;
}
const GAP = 12;

/** 이름 칸들을 흰 여백을 두고 세로로 쌓는다 */
function stack(parts: readonly RgbaImage[]): { image: RgbaImage; spans: [number, number][] } {
  const width = Math.max(...parts.map((p) => p.width));
  const height = parts.reduce((n, p) => n + p.height + GAP, GAP);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const spans: [number, number][] = [];
  let y = GAP;
  for (const p of parts) {
    for (let row = 0; row < p.height; row++)
      data.set(p.data.subarray(row * p.width * 4, (row + 1) * p.width * 4), (y + row) * width * 4);
    spans.push([y, y + p.height]);
    y += p.height + GAP;
  }
  return { image: { width, height, data }, spans };
}

const check = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new RecognizeError('aborted');
};

async function cardColumn(
  col: RgbaImage,
  bands: ReturnType<typeof starBands>,
  ctx: { image: number; column: number; opts: RecognizeOptions },
): Promise<{ rows: RecognizedRow[]; raw: string[] }> {
  const { opts } = ctx;
  const w = col.width;
  const cells: {
    strip: RgbaImage;
    band: (typeof bands)[number];
    bg: [number, number, number];
    row: number;
  }[] = [];
  bands.forEach((band, row) => {
    const y = Math.max(0, band.top - Math.round(w * 0.13));
    const h = band.top - y - 3;
    if (h < 8) return;
    const x = Math.round(w * 0.12);
    const cw = Math.min(Math.round(w * 0.83), w - x);
    const bg = pixel(col, Math.round(w * 0.9), y + Math.floor(h / 2));
    const strip = padScale(
      namePixels(cropRgba(col, { x, y, width: cw, height: h }), isSaturated(bg)),
      2,
      10,
    );
    cells.push({ strip, band, bg, row });
  });
  const texts: string[] = cells.map(() => '');
  const conf: number[] = cells.map(() => 0);
  if (cells.length) {
    const { image, spans } = stack(cells.map((c) => c.strip));
    const res = await opts.ocr.recognize(image, { psm: 6, signal: opts.signal });
    for (const line of res.lines) {
      const mid = (line.bbox.y0 + line.bbox.y1) / 2;
      const k = spans.findIndex(([a, b]) => mid >= a && mid <= b);
      if (k < 0 || !line.text.trim()) continue;
      texts[k] = texts[k] ? `${texts[k]} ${line.text.trim()}` : line.text.trim();
      conf[k] = Math.max(conf[k]!, line.confidence);
    }
    // 묶음 인식에서 빈 칸만 한 줄로 다시 읽는다
    for (let k = 0; k < cells.length; k++) {
      if (texts[k]) continue;
      check(opts.signal);
      const r = await opts.ocr.recognize(cells[k]!.strip, { psm: 7, signal: opts.signal });
      texts[k] = r.text.trim();
      conf[k] = r.lines[0]?.confidence ?? 0;
    }
  }
  const rows = cells.map((c, k): RecognizedRow => {
    const top = Math.max(0, c.band.top - 3);
    const bottom = Math.min(col.height, c.band.bottom + 3);
    const stars = countStripStars(cropRgba(col, { x: 0, y: top, width: w, height: bottom - top }));
    const color = detectFactorColor(c.bg);
    return {
      name: (texts[k] || '이름 미인식').slice(0, 200),
      stars,
      reviewed: false,
      origin: 'ocr',
      confidence: Math.round(conf[k]!),
      raw: texts[k]!.slice(0, 400),
      sources: [`사진 ${ctx.image + 1} · ${ctx.column + 1}열`],
      position: { image: ctx.image, column: ctx.column, row: c.row },
      starMethod: 'strip',
      ...(color ? { colorCategory: color } : {}),
    };
  });
  return { rows, raw: texts };
}

async function blockColumn(
  col: RgbaImage,
  ctx: { image: number; column: number; opts: RecognizeOptions },
): Promise<{ rows: RecognizedRow[]; raw: string[] }> {
  const res = await ctx.opts.ocr.recognize(maskGold(col), { psm: 11, signal: ctx.opts.signal });
  const lines = mergeRows(res.lines).filter((l) => isNameLike(l.text));
  const rows: RecognizedRow[] = [];
  lines.forEach((line, i) => {
    const text = line.text.trim();
    const { name, stars: textStars } = splitStars(text);
    if (!name) return;
    const y0 = Math.max(0, Math.floor(line.bbox.y0 - 3));
    const next = lines[i + 1];
    const lineH = line.bbox.y1 - line.bbox.y0;
    const y1 = Math.min(
      col.height,
      Math.ceil(next ? next.bbox.y0 : line.bbox.y1 + Math.max(35, lineH * 2)),
    );
    const h = Math.max(1, Math.min(y1 - y0, 140));
    const gold = countGoldStars(
      cropRgba(col, { x: 0, y: y0, width: col.width, height: Math.min(h, col.height - y0) }),
    );
    const conflict = textStars != null && gold != null && textStars !== gold;
    rows.push({
      name: name.slice(0, 200),
      stars: conflict ? null : (textStars ?? gold),
      reviewed: false,
      origin: 'ocr',
      confidence: Math.round(line.confidence),
      raw: text.slice(0, 400),
      sources: [`사진 ${ctx.image + 1} · ${ctx.column + 1}열`],
      position: { image: ctx.image, column: ctx.column, row: i },
      starMethod: gold ? 'gold' : 'text',
      ...(conflict ? { conflict: true, variants: [textStars, gold] } : {}),
    });
  });
  return { rows, raw: [res.text] };
}

type OcrLine = Awaited<ReturnType<OcrEngine['recognize']>>['lines'][number];

/**
 * 희소 모드(PSM 11)는 단어마다 줄을 따로 낸다. 세로 가운데가 서로의 높이 안에 드는 줄을 한 줄로 합친다(왼쪽부터).
 */
export function mergeRows(lines: readonly OcrLine[]): OcrLine[] {
  const rows: OcrLine[][] = [];
  const mid = (l: OcrLine) => (l.bbox.y0 + l.bbox.y1) / 2;
  for (const l of [...lines].sort((a, b) => mid(a) - mid(b))) {
    const row = rows.find((r) => {
      const a = r[0]!;
      const h = Math.max(a.bbox.y1 - a.bbox.y0, l.bbox.y1 - l.bbox.y0);
      return Math.abs(mid(a) - mid(l)) <= h * 0.5;
    });
    if (row) row.push(l);
    else rows.push([l]);
  }
  return rows.map((r) => {
    const words = r.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    return {
      text: words
        .map((w) => w.text.trim())
        .filter(Boolean)
        .join(' '),
      confidence: Math.min(...words.map((w) => w.confidence)),
      bbox: {
        x0: Math.min(...words.map((w) => w.bbox.x0)),
        y0: Math.min(...words.map((w) => w.bbox.y0)),
        x1: Math.max(...words.map((w) => w.bbox.x1)),
        y1: Math.max(...words.map((w) => w.bbox.y1)),
      },
    };
  });
}

export async function recognizeFactorImages(
  images: readonly RgbaImage[],
  opts: RecognizeOptions,
): Promise<RecognizeResult> {
  const rows: RecognizedRow[] = [];
  const raw: string[] = [];
  let skipped = 0;
  const total = images.length * opts.columns;
  let done = 0;
  for (let image = 0; image < images.length; image++) {
    const src = images[image]!;
    const cw = Math.floor(src.width / opts.columns);
    for (let column = 0; column < opts.columns; column++) {
      check(opts.signal);
      const col = cropRgba(src, { x: column * cw, y: 0, width: cw, height: src.height });
      const bands = starBands(col);
      const ctx = { image, column, opts };
      if (opts.columns === 2 && bands.length === 0) skipped++;
      else {
        const r =
          opts.columns === 2 && bands.length >= 3
            ? await cardColumn(col, bands, ctx)
            : await blockColumn(col, ctx);
        rows.push(...r.rows);
        raw.push(...r.raw);
      }
      opts.onProgress?.(++done, total);
    }
  }
  if (!rows.some((r) => r.stars !== null)) throw new RecognizeError('no-stars');
  return { rows: readingOrder(rows), raw, skipped };
}

/** 열 단위로 읽은 것을 좌→우 읽기 순서로(사진 → 행 → 열) */
export function readingOrder(rows: readonly RecognizedRow[]): RecognizedRow[] {
  return [...rows].sort((a, b) => {
    const p = a.position;
    const q = b.position;
    if (!p || !q) return 0;
    return p.image - q.image || p.row - q.row || p.column - q.column;
  });
}
