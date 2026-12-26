/**
 * 인자 목록 사진 인식(FAC-03). 자른 RGBA 사진(여러 장이면 이어 붙인 한 장)을 받아 인자 행 후보를 낸다.
 * 픽셀 단계(별 줄·이진화·금색 성분)는 `PixelBackend`로 돌린다(앱 = Worker, 테스트 = 같은 스레드).
 * 결과는 모두 확인 전(reviewed=false)이고 이름은 사전 후보로만 보정한다(호출하는 쪽에서 suggestFactorName).
 *
 * 방식(현행 규칙):
 * - 카드 방식(2열이고 별 줄 3개 이상): 별 줄 위 이름 칸을 잘라 이진화한다. 현행은 칸마다 OCR을 따로 불렀지만,
 *   여기서는 이름 칸을 세로로 쌓아 한 번에 읽고(PSM 6), 줄을 칸에 맞춘다. 비었거나 신뢰도가 낮은 칸만 한국어·영어로 따로 읽는다(PSM 7).
 *   별 수는 별 줄의 금색 열 묶음, 분류 후보는 카드 바탕색.
 * - 블록 방식(1열이거나 별 줄 1~2개): 금색 별을 가리고 PSM 11로 줄을 읽은 뒤, 줄 끝 별 표기와 금색 성분을 맞춘다.
 *   둘이 다르면 별 수를 비우고 충돌로 둔다.
 */
import { createLogger } from '@uma/core';
import { OcrResetError, type OcrEngine, type RgbaImage } from '@uma/vision';
import { splitStars } from '@uma/domain/factors';
import {
  hasFactorHeader,
  ownPart,
  resolveParts,
  toLines,
  type Line,
  type UnsurePart,
} from './detail.ts';
import {
  cardPrep,
  localPixels,
  type CardCell,
  type ColumnPrep,
  type PixelBackend,
  type RecognizedRow,
} from './prepare.ts';

/**
 * 라틴 문자가 든 이름('L'Arc・강심장', 'Shadow Break' 등)은 한국어만으로 읽지 못한다. 그렇다고 처음부터 둘을 함께 쓰면
 * 한국어 이름이 조금 덜 맞아서, 한국어로 읽고 비었거나 신뢰도가 이보다 낮은 칸만 함께 써서 다시 읽는다.
 */
const REREAD_BELOW = 75;

const log = createLogger('factors');

export type { RecognizedRow } from './prepare.ts';

export interface RecognizeOptions {
  columns: 1 | 2;
  /** 계승 상세 화면의 목록만 자른 사진의 번호. 늘 2열로 보고 본인의 인자만 읽는다(D167) */
  detail?: ReadonlySet<number>;
  ocr: OcrEngine;
  signal?: AbortSignal;
  /** 진행(끝낸 칸 수 / 전체 칸 수) */
  onProgress?: (done: number, total: number) => void;
  /** 픽셀 단계를 돌릴 곳(기본: 같은 스레드). 앱은 Worker(`pixelsWorker()`)를 넘긴다 */
  pixels?: PixelBackend;
}

export interface RecognizeResult {
  rows: RecognizedRow[];
  /** 인식 원문(상세 보기용) */
  raw: string[];
  /** 별 줄을 찾지 못한 칸 수(습득 스킬 화면 등) */
  skipped: number;
  /** 본인 것인지 부모 것인지 알 수 없어 넣지 않은 인자(사진마다) */
  unsure: UnsurePart[];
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

const check = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new RecognizeError('aborted');
};

type Ctx = {
  image: number;
  column: number;
  opts: RecognizeOptions;
  /** 한 번 실패하면 같은 인식에서는 다시 시도하지 않는다 */
  english: { ok: boolean };
};
const source = (ctx: Ctx) => `사진 ${ctx.image + 1} · ${ctx.column + 1}열`;

/**
 * 한국어·영어로 함께 읽는다. 영어 데이터를 못 불러오면(처음 쓰는데 오프라인 등) 이번 인식은 한국어로만 이어 간다:
 * 이미 읽은 한국어 결과까지 버리지 않게.
 */
async function readBoth(ctx: Ctx, image: RgbaImage, psm: 7 | 11) {
  const { ocr, signal } = ctx.opts;
  // 다른 작업의 취소로 끊긴 것(OcrResetError)은 영어를 못 쓴다는 뜻이 아니다: 새 인스턴스로 한 번 더 읽는다
  for (let attempt = 0; attempt < 2 && ctx.english.ok; attempt++)
    try {
      return await ocr.recognize(image, { lang: 'kor+eng', psm, signal });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (e instanceof OcrResetError) continue;
      ctx.english.ok = false;
      log.warn('영어 인식 데이터를 쓰지 못해 한국어로만 읽습니다', e);
    }
  return ocr.recognize(image, { lang: 'kor', psm, signal });
}

/** 저장할 신뢰도. 모르면(음수, 안드로이드 ML Kit 일부) 적지 않는다: 저장 형식은 0~100만 받는다(D270) */
const confidenceOf = (n: number): Pick<RecognizedRow, 'confidence'> =>
  n >= 0 ? { confidence: Math.min(100, Math.round(n)) } : {};

async function cardColumn(
  prep: Extract<ColumnPrep, { kind: 'card' }>,
  ctx: Ctx,
): Promise<{ rows: RecognizedRow[]; raw: string[] }> {
  const { opts } = ctx;
  const { cells, spans } = prep;
  const texts: string[] = cells.map(() => '');
  /** 음수는 신뢰도를 모른다는 뜻 */
  const conf: number[] = cells.map(() => -1);
  if (cells.length) {
    const res = await opts.ocr.recognize(prep.stack, { lang: 'kor', psm: 6, signal: opts.signal });
    /** 칸에 들어간 줄 가운데 가장 낮은 신뢰도: 한 줄만 잘못 읽어도 다시 읽는다 */
    const weakest: number[] = cells.map(() => 100);
    for (const line of res.lines) {
      const mid = (line.bbox.y0 + line.bbox.y1) / 2;
      const k = spans.findIndex(([a, b]) => mid >= a && mid <= b);
      if (k < 0 || !line.text.trim()) continue;
      texts[k] = texts[k] ? `${texts[k]} ${line.text.trim()}` : line.text.trim();
      conf[k] = Math.max(conf[k]!, line.confidence);
      // 음수는 신뢰도를 모른다는 뜻(안드로이드 ML Kit 일부): 낮다고 보지 않는다
      if (line.confidence >= 0) weakest[k] = Math.min(weakest[k]!, line.confidence);
    }
    for (let k = 0; k < cells.length; k++) {
      const had = texts[k]!;
      if (had && weakest[k]! >= REREAD_BELOW) continue;
      check(opts.signal);
      const r = await readBoth(ctx, cells[k]!.strip, 7);
      const text = r.text.trim();
      const confidence = r.lines[0]?.confidence ?? 0;
      if (had && (!isNameLike(text) || confidence <= weakest[k]!)) continue;
      texts[k] = text;
      conf[k] = confidence;
    }
  }
  const rows = cells.map((c, k): RecognizedRow => ({
    name: (texts[k] || '이름 미인식').slice(0, 200),
    stars: c.stars,
    reviewed: false,
    origin: 'ocr',
    ...confidenceOf(texts[k] ? conf[k]! : 0),
    raw: texts[k]!.slice(0, 400),
    sources: [source(ctx)],
    position: { image: ctx.image, column: ctx.column, row: c.row },
    starMethod: 'strip',
    ...(c.color ? { colorCategory: c.color } : {}),
  }));
  return { rows, raw: texts };
}

async function blockColumn(
  src: RgbaImage,
  prep: Extract<ColumnPrep, { kind: 'block' }>,
  ctx: Ctx,
  pixels: PixelBackend,
): Promise<{ rows: RecognizedRow[]; raw: string[] }> {
  const { opts } = ctx;
  const res = await readBoth(ctx, prep.masked, 11);
  const lines = mergeRows(res.lines).filter((l) => isNameLike(l.text));
  const regions = lines.map((line, i) => {
    const y0 = Math.max(0, Math.floor(line.bbox.y0 - 3));
    const next = lines[i + 1];
    const lineH = line.bbox.y1 - line.bbox.y0;
    const y1 = Math.min(
      prep.height,
      Math.ceil(next ? next.bbox.y0 : line.bbox.y1 + Math.max(35, lineH * 2)),
    );
    return { y: y0, height: Math.max(1, Math.min(y1 - y0, 140)) };
  });
  check(opts.signal);
  const golds = regions.length
    ? await pixels.goldStars(src, ctx.column, opts.columns, regions)
    : [];
  const rows: RecognizedRow[] = [];
  lines.forEach((line, i) => {
    const text = line.text.trim();
    const { name, stars: textStars } = splitStars(text);
    if (!name) return;
    const gold = golds[i] ?? null;
    const conflict = textStars != null && gold != null && textStars !== gold;
    rows.push({
      name: name.slice(0, 200),
      stars: conflict ? null : (textStars ?? gold),
      reviewed: false,
      origin: 'ocr',
      ...confidenceOf(line.confidence),
      raw: text.slice(0, 400),
      sources: [source(ctx)],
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

/** 계승 상세 화면 한 장: 두 열의 칸을 줄로 맞춰 본인 것일 수 있는 칸만 읽는다 */
async function detailImage(src: RgbaImage, ctx: Omit<Ctx, 'column'>, pixels: PixelBackend) {
  const cells = async (column: number): Promise<CardCell[]> => {
    const prep = await pixels.prepareColumn(src, column, 2, true);
    check(ctx.opts.signal);
    return prep.kind === 'card' ? prep.cells : [];
  };
  const part = ownPart(toLines([await cells(0), await cells(1)]), hasFactorHeader(src));
  const lines = part.lines.map((): Line<RecognizedRow> => [null, null]);
  const raw: string[] = [];
  for (const column of [0, 1] as const) {
    // 줄 번호는 두 열을 맞춘 뒤의 것으로
    const mine = part.lines.flatMap((l, row) => (l[column] ? [{ ...l[column], row }] : []));
    const r = await cardColumn(cardPrep(mine), { ...ctx, column });
    r.rows.forEach((row, i) => (lines[mine[i]!.row]![column] = row));
    raw.push(...r.raw);
  }
  return { part: { ...part, lines, image: ctx.image }, raw };
}

export async function recognizeFactorImages(
  images: readonly RgbaImage[],
  opts: RecognizeOptions,
): Promise<RecognizeResult> {
  const rows: RecognizedRow[] = [];
  const raw: string[] = [];
  const parts: Parameters<typeof resolveParts>[0][number][] = [];
  let skipped = 0;
  const columnsOf = (image: number) => (opts.detail?.has(image) ? 2 : opts.columns);
  const total = images.reduce((n, _, i) => n + columnsOf(i), 0);
  let done = 0;
  const pixels = opts.pixels ?? localPixels;
  const english = { ok: true };
  for (let image = 0; image < images.length; image++) {
    const src = images[image]!;
    if (opts.detail?.has(image)) {
      check(opts.signal);
      const r = await detailImage(src, { image, opts, english }, pixels);
      parts.push(r.part);
      raw.push(...r.raw);
      opts.onProgress?.((done += 2), total);
      continue;
    }
    for (let column = 0; column < opts.columns; column++) {
      check(opts.signal);
      const prep = await pixels.prepareColumn(src, column, opts.columns);
      check(opts.signal);
      const ctx: Ctx = { image, column, opts, english };
      if (prep.kind === 'skip') skipped++;
      else {
        const r =
          prep.kind === 'card'
            ? await cardColumn(prep, ctx)
            : await blockColumn(src, prep, ctx, pixels);
        rows.push(...r.rows);
        raw.push(...r.raw);
      }
      opts.onProgress?.(++done, total);
    }
  }
  const { rows: own, unsure } = resolveParts(parts);
  // 본인의 줄은 여러 사진을 이은 순서 그대로 둔다
  const all = [...readingOrder(rows), ...own];
  if (![all, ...unsure.map((u) => u.rows)].flat().some((r) => r.stars !== null))
    throw new RecognizeError('no-stars');
  return { rows: all, raw, skipped, unsure };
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
