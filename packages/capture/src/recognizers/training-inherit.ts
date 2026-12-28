/**
 * 인자 계승('마음의 계승')의 힌트(D206). HUD가 없어 `other`로 보이는 화면의 아래쪽 결과 창을 읽는다. 창에는 세 줄까지 보이고
 * 줄이 위로 흐르며 새 줄이 아래에 붙는다: 앞에서 본 줄과 겹치는 만큼을 빼고 새 줄만 낸다
 */
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  regionSignature,
  resultInk,
  signatureMaxDiff,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { cleanOcrText } from './factor.ts';
import { similarity } from './support-name.ts';
import { CHANGED, covered, gameColumn, voteKey, withLatin } from './training-region.ts';

/** 결과 창 안에서 줄이 흐르는 자리: 게임 열 왼쪽에서, 화면 가운데에서 아래로(열 폭 대비, 태블릿 실측). 창은 가운데에 붙는다(T24) */
const LINES = { x: 0.06, down: 0.463, width: 0.88, height: 0.166 };
/** 위아래가 잘리지 않은 줄의 높이(열 폭 대비). 흐르는 중에 끝이 잘린 줄은 이보다 낮다 */
const LINE_MIN = 0.0255;
/** 창 바깥 테두리 안쪽의 흰 바탕이 이만큼은 있어야 결과 창이다 */
const WHITE_MIN = 0.6;

/** 힌트 결과 문구: "「X」의 힌트 Lv이 N 올랐다", "힌트 Lv UP: X +N"(선택지의 '힌트' 낱말만으로는 고르지 않는다) */
export const HINT_RESULT = /힌트\s*(?:L\s*[vV]|레벨)|힌트.*올랐/;

/** 오른 값. `parseHintText`가 읽는 자리와 같다: 'Lv'이 숫자로 읽힌 것을 오른 값으로 보지 않는다. 못 읽었으면 없음 */
const amountOf = (text: string): string | undefined => {
  const m = /\+(\d+)|(\d+)(?:단계|레벨)?(?:상승|올)/.exec(voteKey(text));
  return m?.[1] ?? m?.[2];
};
/** 견줄 것: 괄호와 띄어쓰기를 뺀 이름과 오른 값. 그 사이의 'Lv'은 읽을 때마다 달라 넣지 않는다 */
function parts(line: string) {
  const k = voteKey(line).replace(/[『「』」]/g, '');
  const at = k.search(/의?힌트|상한|이\(가\)/);
  return { name: at > 0 ? k.slice(0, at) : k, amount: amountOf(line) };
}
/** 같은 줄인지. 한쪽의 오른 값을 못 읽었으면 이름이 똑같은 것으로 안다: 새 줄로 내면 +1이 더해진다(D236) */
const equal = (a: string, b: string): boolean => {
  const [p, q] = [parts(a), parts(b)];
  return p.name === q.name && (p.amount === q.amount || !p.amount || !q.amount);
};
/** 글자 몇 개를 다르게 읽은 같은 줄일 수 있는지 */
const near = (a: string, b: string): boolean => {
  const [p, q] = [parts(a), parts(b)];
  return equal(a, b) || (p.amount === q.amount && similarity(p.name, q.name) >= 0.7);
};

/**
 * 이번 창의 줄마다 앞에서 본 줄의 번호. 새 줄이면 -1. 이름이 한 글자만 다른 스킬이 많아(교토 경기장○·도쿄 경기장○) 닮은
 * 것만으로는 같은 줄로 보지 않는다(D229): 겹친 줄 가운데 똑같은 줄이 하나는 있어야 나머지의 다른 글자를 잘못 읽은 것으로
 * 본다. 겹치는 줄이 없으면(창을 건너뜀) 똑같은 줄만 뺀다. 다르게 읽힌 줄이 다시 나가는 것은 받는 쪽(`replay`)이 같은
 * 스킬로 거른다
 */
export function matchLines(before: readonly string[], now: readonly string[]): number[] {
  for (let n = Math.min(before.length, now.length); n > 0; n--) {
    const from = before.length - n;
    const tail = before.slice(from);
    if (tail.every((l, i) => near(l, now[i]!)) && tail.some((l, i) => equal(l, now[i]!)))
      return now.map((_, i) => (i < n ? from + i : -1));
  }
  return now.map((l) => before.findLastIndex((b) => equal(b, l)));
}

/** 글자가 있는 행의 묶음 가운데 잘리지 않은 줄 */
function wholeLines({ data, width, height }: RgbaImage, minHeight: number): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  for (let y = 0; y <= height; y++) {
    let ink = 0;
    for (let x = 0; y < height && x < width; x++) if (data[(y * width + x) * 4]! < 128) ink++;
    if (ink >= 2) {
      if (from < 0) from = y;
      continue;
    }
    if (from >= 0 && y - from >= minHeight) out.push([from, y]);
    from = -1;
  }
  return out;
}

/** 그 행만 남긴 그림(위아래에 흰 여백) */
function rowOf(img: RgbaImage, [top, bottom]: [number, number]): RgbaImage {
  const pad = Math.round((bottom - top) / 3);
  const height = bottom - top + pad * 2;
  const data = new Uint8ClampedArray(img.width * height * 4).fill(255);
  data.set(img.data.subarray(top * img.width * 4, bottom * img.width * 4), pad * img.width * 4);
  return { width: img.width, height, data };
}

type Shown = Pick<AnalyzedFrame['info'], 'area' | 'width' | 'height'>;

export interface InheritReader {
  /** `other` 화면 하나를 본다. seen = 방금 끝난 이벤트에서 이미 낸 힌트(그 결과 창이 남아 있을 수 있다) */
  read(
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    seen: ReadonlySet<string>,
  ): Promise<RecognitionEvent[]>;
  /** 다른 화면(육성 메인·이벤트)이다. 이번에 낸 힌트를 돌려주고, 이 화면의 게임 영역을 기억한다 */
  leave(shown: Shown): string[];
}

export function inheritReader(): InheritReader {
  let scene = 1;
  let count = 0;
  /** 이번 계승에서 본 줄(위에서부터). key = 힌트로 냈으면 그 key */
  let lines: { text: string; key: string | null }[] = [];
  let last: Uint8Array | null = null;
  /**
   * 마지막으로 알아본 육성 화면. `other`에는 맞춰 볼 것이 없어 노치가 있어도 화면 전체를 게임 영역으로 보므로, 같은 크기의
   * 프레임이면 그때의 영역을 쓴다: 창의 자리가 노치의 반만큼 어긋난다(T24)
   */
  let known: Shown | null = null;
  return {
    leave({ area, width, height }) {
      known = { area, width, height };
      const out = lines.flatMap((l) => (l.key ? [l.text] : []));
      if (lines.length) scene++;
      count = 0;
      lines = [];
      last = null;
      return out;
    },
    async read(frame, ctx, seen) {
      if (!ctx.ocr) return [];
      const { id, width, height } = frame.info;
      const { area } =
        known && known.width === width && known.height === height ? known : frame.info;
      const { x, width: unit } = gameColumn(area);
      const rect: Rect = {
        x: x + LINES.x * unit,
        y: area.y + area.height / 2 + LINES.down * unit,
        width: LINES.width * unit,
        height: LINES.height * unit,
      };
      if (rect.y + rect.height > area.y + area.height || covered(frame, rect, 0)) return [];
      // 대기 화면마다 도는 검사라 작게 줄여 먼저 본다
      const small = await ctx.analyzer.crop(id, rect, 120);
      let white = 0;
      for (let i = 0; i < small.data.length; i += 4)
        if (Math.min(small.data[i]!, small.data[i + 1]!, small.data[i + 2]!) >= 200) white++;
      if (white * 4 < small.data.length * WHITE_MIN) return [];
      const ink = resultInk(await ctx.analyzer.crop(id, rect, 4096));
      if (!ink) return [];
      const sig = regionSignature(ink);
      if (last && signatureMaxDiff(sig, last) <= CHANGED) return [];
      const now: string[] = [];
      const k = ink.width / rect.width;
      for (const row of wholeLines(ink, LINE_MIN * unit * k)) {
        const { ocr, signal } = ctx;
        const line = rowOf(ink, row);
        const read = async (lang?: 'kor+eng') =>
          cleanOcrText(
            (await ocr.recognize(line, { psm: 7, signal, ...(lang ? { lang } : {}) })).text,
          );
        const first = await read();
        const text = HINT_RESULT.test(first) ? await withLatin(ctx, first, read) : first;
        if (text) now.push(text);
      }
      // 읽은 뒤에 적는다: 오류가 나면 다음 프레임에 다시 읽는다
      last = sig;
      const out: RecognitionEvent[] = [];
      const send = (key: string, text: string) =>
        out.push({
          type: 'training-hint',
          at: frame.at,
          key,
          text,
          raw: [text],
          votes: { text: 1, total: 1 },
        });
      const found = matchLines(
        lines.map((l) => l.text),
        now,
      );
      now.forEach((text, i) => {
        const was = lines[found[i]!];
        const isNew = () => HINT_RESULT.test(text) && ![...seen].some((s) => equal(s, text));
        if (was) {
          // 처음에 흐리게 읽혀 힌트로 내지 못한 줄이 이제 힌트로 읽혔다(D321)
          if (!was.key && !HINT_RESULT.test(was.text) && isNew()) {
            was.text = text;
            was.key = `inherit${scene}:${++count}`;
            send(was.key, text);
            return;
          }
          // 처음에 못 읽은 오른 값을 이제 읽었으면 같은 key로 고쳐 낸다(D236)
          if (amountOf(was.text) || !amountOf(text)) return;
          was.text = text;
          if (was.key) send(was.key, text);
          return;
        }
        const key = isNew() ? `inherit${scene}:${++count}` : null;
        lines.push({ text, key });
        if (key) send(key, text);
      });
      ctx.debug?.(
        `UmaCapture inherit scene=${scene} lines=${now.length} new=${found.filter((k) => k < 0).length} hints=${out.length}`,
      );
      return out;
    },
  };
}
