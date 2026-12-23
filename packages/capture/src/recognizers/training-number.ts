/**
 * 육성 HUD의 숫자 칸 읽기(D86·D107): 모양으로 읽고, 확실하지 않을 때만 글자 인식을 쓴다.
 * 앞의 값과 크게 다른 값은 다음 프레임에서도 같아야 받아들인다. 그림이 그대로면 정해진 횟수만 다시 읽는다.
 */
import {
  binarizeForOcr,
  readDigits,
  regionSignature,
  signatureMaxDiff,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { cleanOcrText } from './factor.ts';
import { CHANGED, isFlat, toNumber } from './training-region.ts';

export interface NumberRule {
  max: number;
  /** 앞의 값 다음에 바로 나올 만한 값인가. 아니면 한 번 더 확인한다 */
  expected: (before: number, now: number) => boolean;
  /** 모양으로 확실히 읽었으면 크게 달라도 바로 낸다 */
  trustShape?: boolean;
}

/**
 * 남은 턴: 그대로거나 하나 줄어든다. 화면을 못 본 사이 여러 턴이 지났을 수 있어 확실한 숫자는 바로 낸다: 건너뛴 턴은
 * 상태 계산이 뒤의 읽기로 바로잡고, 여기서 비워 두면 다음 턴으로 짐작해 헛 줄이 생긴다(D106)
 */
export const TURNS_RULE: NumberRule = {
  max: 99,
  trustShape: true,
  expected: (before, now) => now === before || now === before - 1,
};
/** 스탯·Pt: 한 번에 크게 늘지 않고 거의 줄지 않는다(자릿수를 잃거나 테두리가 숫자로 붙으면 벗어난다) */
const grows = (before: number, now: number) => now >= before * 0.9 && now <= before + 150;
export const STAT_RULE: NumberRule = { max: 2000, expected: grows };
export const PT_RULE: NumberRule = { max: 9999, expected: grows };

/** 같은 그림을 읽는 횟수 */
const MAX_READS = 3;
/** 이만큼 표를 받으면 확인된 값 */
const CONFIRMED = 2;
/** 같은 그림을 다시 읽을 때의 확대 높이. 같은 그림을 같은 방법으로 읽으면 늘 같은 답이라 확인이 되지 않는다 */
const AGAIN_HEIGHT = 64;

export interface NumberValue {
  value: number | null;
  /**
   * 이 값이 따로 읽어 연달아 같게 나온 횟수(0~2). 그림이 바뀌었거나 다른 전처리로 읽은 것만 센다.
   * 0이면 지금 그림에서 읽은 값이 아니다(못 읽었거나 확인을 기다리는 동안 앞의 값)
   */
  agree: number;
}

interface Cell {
  sig: Uint8Array;
  /** 마지막으로 낸 값 */
  value: number | null;
  /** 이 그림(또는 이어진 그림)에서 읽은 값 → 표 */
  votes: Map<number, number>;
  /** 이 그림을 읽은 횟수 */
  reads: number;
  done: boolean;
}

export interface NumberReader {
  /** 지금 칸을 읽는다. 못 읽었거나 아직 확인하지 못했으면 앞의 값 */
  read(
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    name: string,
    rect: Rect,
    rule: NumberRule,
  ): Promise<NumberValue>;
  /** 읽지 않고 앞의 값만 */
  last(name: string): NumberValue;
}

/**
 * 한 번 읽기: 값과 믿는 정도(표). 글자 인식이 낸 자릿수가 보이는 숫자 수와 다르면 반 표.
 * again이면 같은 그림이라 다른 전처리로 읽는다
 */
async function readOnce(
  ctx: RecognizerContext,
  img: RgbaImage,
  max: number,
  again: boolean,
): Promise<{ value: number; weight: number; sure: boolean } | null> {
  const bin = again ? binarizeForOcr(img, AGAIN_HEIGHT) : binarizeForOcr(img);
  const shape = readDigits(bin);
  if (shape.sure) {
    const value = toNumber(shape.text, max);
    if (value !== null) return { value, weight: 1, sure: true };
  }
  if (!ctx.ocr) return null;
  const picture = again ? bin : (shape.image ?? bin);
  const res = await ctx.ocr.recognize(picture, { psm: 7, signal: ctx.signal });
  const text = cleanOcrText(res.text).replace(/[^\dOolI|]/g, '');
  const value = toNumber(text, max);
  if (value === null) return null;
  const agrees = !shape.text || text.length === shape.text.length;
  return { value, weight: agrees ? 1 : 0.5, sure: false };
}

const result = (cell: Cell | undefined): NumberValue => {
  if (!cell || cell.value === null) return { value: null, agree: 0 };
  const votes = Math.floor(cell.votes.get(cell.value) ?? 0);
  return { value: cell.value, agree: Math.min(CONFIRMED, votes) };
};

export function createNumberReader(): NumberReader {
  const cells = new Map<string, Cell>();
  return {
    last: (name) => result(cells.get(name)),
    async read(frame, ctx, name, rect, rule) {
      const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
      const sig = regionSignature(img);
      const prev = cells.get(name);
      const same = !!prev && signatureMaxDiff(sig, prev.sig) <= CHANGED;
      if (same && prev.done) return result(prev);
      const before = prev?.value ?? null;
      const cell: Cell = {
        sig: same ? prev.sig : sig,
        value: before,
        votes: new Map(same ? prev.votes : []),
        reads: (same ? prev.reads : 0) + 1,
        done: false,
      };
      const got = isFlat(sig) ? null : await readOnce(ctx, img, rule.max, cell.reads % 2 === 0);
      if (got) {
        const { value, weight, sure } = got;
        // 그림이 바뀌었어도 지금 값이나 확인을 기다리던 값이 다시 나오면 이어서 센다
        const carry = !same && prev && (!prev.done || value === before);
        const waiting = carry ? (prev.votes.get(value) ?? 0) : 0;
        const votes = (cell.votes.get(value) ?? 0) + waiting + weight;
        cell.votes.set(value, votes);
        const usual = before === null || (sure && rule.trustShape) || rule.expected(before, value);
        const rival = cell.value === null ? 0 : (cell.votes.get(cell.value) ?? 0);
        if (votes >= (usual ? 1 : CONFIRMED) && (value === cell.value || votes > rival))
          cell.value = value;
        cell.done = votes >= CONFIRMED;
      }
      if (cell.reads >= MAX_READS) cell.done = true;
      cells.set(name, cell);
      return result(cell);
    },
  };
}
