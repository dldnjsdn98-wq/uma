/**
 * 스킬을 실제로 배운 때(D188): '스킬 획득 확인' 창의 이름을 들고 있다가 '스킬 획득 완료' 창이 뜨면 배운 것으로 낸다.
 * 완료 창에는 그림만 있고 이름이 없다. 확인 창에서 스킬 화면으로 돌아와 한동안 완료 창이 없으면(취소) 버린다. 확인 창에서 못 읽은 이름이 있으면
 * 스킬 화면에서 고른 표시를 보고 있던 줄로 채운다(D333).
 * 두 창은 따로 알아보는 화면이 아니므로(`other`) 스킬 화면을 보던 중에만 창의 초록 제목 띠를 찾는다
 */
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  binarizeForOcr,
  colorDistance,
  regionSignature,
  resizeRgba,
  signatureMaxDiff,
  type Rect,
  type RgbaImage,
} from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext, ScreenRecognizer } from '../registry.ts';
import { similarity } from './support-name.ts';
import { attempt, CHANGED, cleanOcrText, covered, readRegion, voteKey } from './training-region.ts';
import type { PickedRows } from './training-skills.ts';

/** 자리의 단위는 게임 열 폭, 가로는 열 왼쪽에서(태블릿 실측). 세로는 창마다 달라 제목 띠부터 찾는다 */
const TITLE = { green: [125, 203, 8] as const, height: 0.082, sideX: 0.13, sideWidth: 0.12 };
const TITLE_TEXT = { x: 0.25, width: 0.5 };
/** 확인 창의 스킬 카드: 글자가 없는 세로 띠, 카드 윗변에서 이름까지, 이름 칸 */
const CARD = { edgeX: 0.86, edgeWidth: 0.02, minHeight: 0.08 };
const NAME = { x: 0.215, width: 0.6, down: 0.014, height: 0.0434 };
/** 카드 바깥 바탕(242)과 카드(205) 사이 */
const CARD_MAX = 228;

/** 화면 세로 전체에서 창의 초록 제목 띠를 찾는다. 없으면 null */
function titleBand(strip: RgbaImage, minRows: number): { top: number; bottom: number } | null {
  let from = -1;
  for (let y = 0; y <= strip.height; y++) {
    let n = 0;
    for (let x = 0; y < strip.height && x < strip.width; x++) {
      const i = (y * strip.width + x) * 4;
      const c = [strip.data[i]!, strip.data[i + 1]!, strip.data[i + 2]!];
      if (colorDistance(c, TITLE.green) <= 45) n++;
    }
    if (n >= strip.width * 0.6) {
      if (from < 0) from = y;
      continue;
    }
    if (from >= 0 && y - from >= minRows) return { top: from, bottom: y };
    from = -1;
  }
  return null;
}

/**
 * 카드들의 윗변(띠의 세로 좌표). 위가 잘린 카드는 이름이 안 보이므로 뺀다. 띠가 창 아래의 초록 [스킬 획득] 단추에 닿으면
 * 끝이다. all = 창의 카드를 모두 보았다: 창은 크기가 정해져 있어, 마지막 카드 아래가 카드 한 장보다 넓게 비어 있으면 더 없다.
 * 카드 색으로는 가르지 않는다(은색·금색·보라가 있다)
 */
function cardTops(strip: RgbaImage, minRows: number): { tops: number[]; all: boolean } {
  const { data, width, height } = strip;
  const tops: number[] = [];
  let from = -1;
  let tallest = 0;
  let last = 0;
  let end = height;
  for (let y = 0; y <= height; y++) {
    let [r, g, b] = [255, 255, 255];
    if (y < height) {
      [r, g, b] = [0, 0, 0];
      for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) {
        r += data[i]! / width;
        g += data[i + 1]! / width;
        b += data[i + 2]! / width;
      }
    }
    if (g - b >= 90 && g > r) {
      end = y;
      break;
    }
    const isCard = Math.min(r, g, b) < CARD_MAX;
    if (isCard && from < 0) from = y;
    if (isCard || from < 0) continue;
    if (y - from >= minRows) {
      if (from > 0) tops.push(from);
      tallest = Math.max(tallest, y - from);
      last = y;
    }
    from = -1;
  }
  return { tops, all: end < height && tops.length > 0 && end - last >= tallest };
}

/** 같은 카드의 윗변이 프레임마다 흔들리는 폭(px). 카드는 이보다 훨씬 높다 */
const TOP_SHAKE = 4;
/** 윗변이 y인 카드의 값 */
const atCard = <T>(cards: ReadonlyMap<number, T>, y: number): T | undefined =>
  [...cards].find(([top]) => Math.abs(top - y) <= TOP_SHAKE)?.[1];

type Dialog = { kind: 'confirm'; top: number } | { kind: 'done' } | null;

/** 확인 창의 카드를 글자로 못 읽을 때 다시 읽는 횟수. 덮인 카드는 세지 않는다 */
const NAME_TRIES = 4;

/**
 * 확인 창이 닫히고 완료 창이 뜨는 사이에 스킬 화면이 잠깐 보일 수 있다(D366, 실기기 0.5초). 스킬 화면을 처음 본 뒤 이만큼 안에
 * 완료 창이 떠야 그 확인 창의 것이다: 취소하고 다시 골라 사는 데는 이보다 오래 걸린다
 */
const DONE_WITHIN_MS = 2000;
/**
 * 마지막으로 본 확인 창과 그 스킬 화면 사이. 멈춘 화면은 2초(`keepAliveMs`)마다 한 장만 오므로 확인 창은 누르기 한참 전에
 * 본 것일 수 있다. 이보다 훨씬 길면 그 사이를 못 본 것이라 믿지 않는다
 */
const CONFIRM_GAP_MS = 4000;
/** 확인 창의 카드 자리를 한 번 본 것 */
interface List {
  sig: Uint8Array;
  /** 카드의 윗변과, 읽은 카드의 이름 */
  tops: readonly number[];
  read: Map<number, string>;
  /** 글자로 못 읽은 횟수와 아직 못 읽은 카드 수 */
  tries: number;
  left: number;
  /** 모두 몇 장인지. 모르면 null */
  total: number | null;
  /** 카드마다 이름 글자가 차지한 폭(이름 칸 높이 대비) */
  widths: Map<number, number>;
}

/**
 * 카드를 모두 본 확인 창에서 카드마다 읽은 이름들. 창이 나타나거나 닫히며 흐려진 프레임은 같은 카드를 다르게 읽는다: 읽은 이름을
 * 모두 배운 것으로 치면 카드보다 많아진다(D391)
 */
interface WholeList {
  /** 이 모양을 본 프레임 수 */
  frames: number;
  /** 카드마다 이름 키 → 원문과 그렇게 보인 프레임 수 */
  cards: Map<string, { text: string; frames: number }>[];
}

type Vote = [key: string, seen: { text: string; frames: number }];

/**
 * 이름 칸에서 글자가 있는 가로 자리(px). 없으면 null. 왼쪽부터 보다가 글자 높이의 두 배 넘게 비면 끝으로 본다
 */
function textSpan(img: RgbaImage): { from: number; to: number } | null {
  const bin = binarizeForOcr(img);
  const pad = 8;
  const k = (bin.width - pad * 2) / img.width;
  const gap = (bin.height - pad * 2) * 2;
  let from = -1;
  let to = -1;
  for (let x = pad; x < bin.width - pad; x++) {
    let ink = false;
    for (let y = pad; y < bin.height - pad && !ink; y++)
      ink = bin.data[(y * bin.width + x) * 4]! < 128;
    if (ink) {
      if (from < 0) from = x;
      to = x;
    } else if (from >= 0 && x - to > gap) break;
  }
  return from < 0 ? null : { from: (from - pad) / k, to: (to + 1 - pad) / k };
}

/** 글자 수에 견준 폭: 빈칸은 반 글자로 센다 */
const lettersIn = (name: string) =>
  [...name.trim()].reduce((n, c) => n + (/\s/.test(c) ? 0.5 : 1), 0);
/** 한 글자의 폭(이름 칸 높이 대비. 태블릿 실측: 0.60~0.61, 문장 부호가 많으면 0.54) */
const LETTER_WIDTH = 0.6;
/** 이름의 글자 수로 어림한 폭과 이만큼까지 다르면 그 이름일 수 있다. 두 글자와 세 글자는 0.5 다르다 */
const WIDTH_SLACK = 0.25;

/** 고른 줄의 이름이 확인 창의 어느 이름과도 이만큼 닮지 않았으면 다시 고른 것이다 */
const SAME_NAME = 0.6;

/** picked: 스킬 화면에서 지금 고른 표시가 있는 줄(key → 이름). 스킬 화면 인식기가 채운다 */
export function trainingLearnedRecognizer(picked: PickedRows = new Map()): ScreenRecognizer {
  /** 스킬 화면을 본 뒤인지: 그때만 창을 찾는다 */
  let armed = false;
  /** 확인 창에서 읽은 이름(글자 묶음 → 읽은 그대로) */
  let names = new Map<string, string>();
  let count = 0;
  let title: { sig: Uint8Array; kind: 'confirm' | 'done' | null } | null = null;
  let list: List | null = null;
  /** 카드 수마다 모은 이름. 카드 수를 잘못 센 프레임이 섞여도 오래 본 쪽을 쓴다 */
  let whole = new Map<number, WholeList>();
  let confirmed = false;
  /** 확인 창을 마지막으로 본 때와, 그 뒤에 스킬 화면을 처음 본 때(아직이면 null) */
  let confirmAt = -Infinity;
  let awayAt: number | null = null;
  /** 확인 창이 떴을 때 스킬 화면에서 고른 표시가 보이던 줄. 스킬 화면이 잠깐 다시 보이면 picked는 비워진다 */
  let chosen: string[] = [];
  /** 고른 표시를 보았지만 확인 창이 떴을 때는 스크롤로 벗어나 있던 줄. 그사이 풀렸을 수 있다 */
  let chosenAway: string[] = [];
  const rowsWhere = (shown: boolean) =>
    [...picked.values()].flatMap((r) => (r.shown === shown ? [r.name] : []));
  const forget = () => {
    names = new Map();
    title = null;
    list = null;
    whole = new Map();
    confirmed = false;
    awayAt = null;
    chosen = chosenAway = [];
  };
  /** 확인 창에서 스킬 화면으로 돌아왔는데 취소한 것이 분명한지: 오래 지났거나 다른 스킬을 골랐다 */
  const cancelled = (at: number) => {
    const from = awayAt ?? at;
    if (from - confirmAt > CONFIRM_GAP_MS || at - from > DONE_WITHIN_MS) return true;
    const known = [...names.keys()];
    return (
      !list?.left &&
      rowsWhere(true).some((p) => !known.some((n) => similarity(voteKey(p), n) >= SAME_NAME))
    );
  };

  async function findDialog(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<Dialog> {
    const { area, id } = frame.info;
    const unit = Math.min(area.width, (area.height * 9) / 16);
    const left = area.x + (area.width - unit) / 2;
    const side: Rect = {
      x: left + TITLE.sideX * unit,
      y: area.y,
      width: TITLE.sideWidth * unit,
      height: area.height,
    };
    const strip = await ctx.analyzer.crop(id, side, 4096);
    const k = side.height / strip.height;
    const band = titleBand(strip, (TITLE.height * unit * 0.7) / k);
    if (!band) return null;
    const text: Rect = {
      x: left + TITLE_TEXT.x * unit,
      y: area.y + band.top * k,
      width: TITLE_TEXT.width * unit,
      height: (band.bottom - band.top) * k,
    };
    if (covered(frame, text)) return null;
    const r = await readRegion(frame, ctx, text, { white: true, skipIf: title?.sig ?? null });
    if (!r.skipped) {
      const t = voteKey(r.text ?? '');
      const kind = /획득.?완료/.test(t) ? 'done' : /획득.?확인/.test(t) ? 'confirm' : null;
      title = { sig: r.sig, kind };
      ctx.debug?.(`UmaCapture learn title=${kind ?? 'n'} names=${names.size}`);
    }
    if (title?.kind === 'confirm') return { kind: 'confirm', top: text.y + text.height };
    return title?.kind === 'done' ? { kind: 'done' } : null;
  }

  /**
   * 카드의 이름. 못 읽었으면 글자에 맞춰 잘라 다시 읽는다: 두 글자 이름은 넓은 칸의 왼쪽 끝에만 있어 기기의 글자 인식이
   * 놓친다(D398). 같은 그림을 다시 넣으면 답도 같으므로, 자른 것도 안 되면 이진화하지 않은 그림을 키워 읽는다
   */
  async function readName(frame: AnalyzedFrame, ctx: RecognizerContext, rect: Rect) {
    const { text } = await readRegion(frame, ctx, rect, { latin: true });
    if (text && text.length >= 2) return { text, width: null };
    const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
    const span = textSpan(img);
    if (!span) return { text: null, width: null };
    const k = rect.width / img.width;
    const margin = rect.height * 0.4;
    const x = Math.max(rect.x, rect.x + span.from * k - margin);
    const tight: Rect = { ...rect, x, width: rect.x + span.to * k + margin - x };
    const width = ((span.to - span.from) * k) / rect.height;
    const again = await readRegion(frame, ctx, tight, { latin: true });
    if (again.text && again.text.length >= 2) return { text: again.text, width };
    const plain = await ctx.analyzer.crop(frame.info.id, tight, 4096);
    const big = resizeRgba(plain, plain.width * 3, plain.height * 3);
    const last = cleanOcrText((await ctx.ocr!.recognize(big, { psm: 7, signal: ctx.signal })).text);
    return { text: last.length >= 2 ? last : null, width };
  }

  async function readNames(frame: AnalyzedFrame, ctx: RecognizerContext, top: number) {
    const { area, id } = frame.info;
    const unit = Math.min(area.width, (area.height * 9) / 16);
    const left = area.x + (area.width - unit) / 2;
    const edge: Rect = {
      x: left + CARD.edgeX * unit,
      // 제목 띠의 그림자 아래부터
      y: top + 0.02 * unit,
      width: CARD.edgeWidth * unit,
      height: area.y + area.height - top - 0.02 * unit,
    };
    const all: Rect = { ...edge, x: left + NAME.x * unit, width: NAME.width * unit };
    const sig = regionSignature(await ctx.analyzer.crop(id, all, 400), 16, 32);
    const same = !!list && signatureMaxDiff(sig, list.sig) <= CHANGED;
    if (same && (!list!.left || list!.tries >= NAME_TRIES)) return tally(list!);
    const now = same
      ? list!
      : {
          sig,
          read: new Map<number, string>(),
          tops: [],
          tries: 0,
          left: 0,
          total: null,
          widths: new Map(),
        };
    const strip = await ctx.analyzer.crop(id, edge, 4096);
    const k = edge.height / strip.height;
    const { tops, all: complete } = cardTops(strip, (CARD.minHeight * unit) / k);
    now.tops = tops;
    now.total = complete && !covered(frame, edge, 0) ? tops.length : null;
    let failed = !tops.length;
    let hidden = 0;
    for (const y of tops) {
      if (atCard(now.read, y) !== undefined) continue;
      const name: Rect = {
        x: left + NAME.x * unit,
        y: edge.y + y * k + NAME.down * unit,
        width: NAME.width * unit,
        height: NAME.height * unit,
      };
      // 덮였거나 못 읽은 카드가 남으면 그림이 그대로여도 다시 본다(D333)
      if (covered(frame, name)) {
        hidden++;
        continue;
      }
      const { text, width } = await readName(frame, ctx, name);
      if (width !== null) now.widths.set(y, width);
      if (text) {
        names.set(voteKey(text), text);
        now.read.set(y, text);
      } else failed = true;
    }
    if (failed) now.tries++;
    const unread = tops.length ? tops.filter((y) => atCard(now.read, y) === undefined).length : 1;
    if (!same || unread !== now.left || failed)
      ctx.debug?.(
        `UmaCapture learn cards=${tops.length} read=${tops.length - unread} covered=${hidden} tries=${now.tries} total=${now.total ?? 'n'}`,
      );
    now.left = unread;
    // 읽은 뒤에 적는다: 오류가 나면 다음 프레임에 다시 읽는다
    list = now;
    tally(now);
  }

  /** 이 프레임에 보인 카드마다의 이름에 한 표씩 더한다 */
  function tally({ total, tops, read }: List) {
    if (!total) return;
    const seen = whole.get(total) ?? { frames: 0, cards: tops.map(() => new Map()) };
    whole.set(total, seen);
    seen.frames++;
    tops.forEach((y, i) => {
      const text = atCard(read, y);
      if (!text) return;
      const votes = seen.cards[i]!;
      const key = voteKey(text);
      votes.set(key, { text, frames: (votes.get(key)?.frames ?? 0) + 1 });
    });
  }

  /** 카드를 모두 읽은 창이면 카드마다 하나씩의 이름. 표가 같으면 스킬 화면에서 고른 이름과 닮은 쪽 */
  function namesByCard(): string[] | null {
    const [best] = [...whole.values()].sort((a, b) => b.frames - a.frames);
    if (!best?.cards.every((votes) => votes.size)) return null;
    const known = (key: string) => Math.max(0, ...chosen.map((n) => similarity(voteKey(n), key)));
    return best.cards.map((votes) => {
      const better = ([a, x]: Vote, [b, y]: Vote) => y.frames - x.frames || known(b) - known(a);
      return [...votes].sort(better)[0]![1].text;
    });
  }

  /**
   * 한 장만 못 읽었고, 고른 표시를 보았던 줄 가운데 읽은 이름이 아닌 것도 하나뿐이면 그것이다(D398). 스크롤로 벗어난 줄은
   * 그사이 풀렸을 수 있으니, 못 읽은 카드의 글자 폭이 그 이름의 글자 수와 맞을 때만이다
   */
  function fillAway({ tops, read, widths }: List): boolean {
    const rest = [...new Set([...chosen, ...chosenAway])].filter(
      (n) => ![...names.keys()].some((k) => similarity(voteKey(n), k) >= SAME_NAME),
    );
    const unread = tops.filter((y) => atCard(read, y) === undefined);
    if (rest.length !== 1 || unread.length !== 1) return false;
    const width = atCard(widths, unread[0]!);
    if (width === undefined) return false;
    const want = lettersIn(rest[0]!) * LETTER_WIDTH;
    if (Math.abs(width - want) > want * WIDTH_SLACK) return false;
    names.set(voteKey(rest[0]!), rest[0]!);
    return true;
  }

  return {
    id: 'training:learned',
    // 확인 창은 패널에 덮이면 서포트 상세로 보이기도 한다
    kinds: ['training-skills', 'training-hud', 'training-event', 'support-detail', 'other'],
    async recognize(frame, ctx) {
      const { kind } = frame.info;
      if (kind === 'training-skills' || kind === 'training-hud' || kind === 'training-event') {
        armed = kind === 'training-skills';
        if (!armed || !confirmed || cancelled(frame.at)) forget();
        else awayAt ??= frame.at;
        return [];
      }
      if (!armed || !ctx.ocr) return [];
      const dialog = await attempt(ctx, 'learn', () => findDialog(frame, ctx));
      if (dialog?.kind === 'confirm') {
        // 스킬 화면을 거쳐 온 확인 창은 새로 고른 것이다: 앞의 이름을 섞지 않는다
        if (awayAt !== null) {
          names = new Map();
          list = null;
          whole = new Map();
          awayAt = null;
          confirmed = false;
        }
        if (!confirmed) [chosen, chosenAway] = [rowsWhere(true), rowsWhere(false)];
        confirmed = true;
        confirmAt = frame.at;
        await attempt(ctx, 'learn names', () => readNames(frame, ctx, dialog.top));
      }
      if (dialog?.kind !== 'done') return [];
      if (awayAt !== null && cancelled(frame.at)) forget();
      awayAt = null;
      // 확인 창은 고른 줄을 모두 산다. 못 읽은 카드가 있으면 고른 표시를 보던 줄로 채우되, 창의 카드 수와 꼭 맞을 때만이다:
      // 사지 않은 스킬을 배운 것으로 적느니 못 배운 것으로 남긴다
      let filled = 0;
      const byCard = confirmed ? namesByCard() : null;
      if (byCard) names = new Map(byCard.map((n) => [voteKey(n), n]));
      else if (confirmed && list?.left) {
        const more = new Map(
          chosen.map((n) => [voteKey(n), n] as const).filter(([k]) => !names.has(k)),
        );
        if (names.size + more.size === list.total) {
          for (const [k, n] of more) names.set(k, n);
          filled = more.size;
        } else if (list.total === names.size + 1 && fillAway(list)) filled = 1;
        else
          ctx.debug?.(
            `UmaCapture learn unread=${list.left} picked=${more.size} total=${list.total ?? 'n'} fill=0`,
          );
      }
      confirmed = false;
      picked.clear();
      if (!names.size) return [];
      const batch = ++count;
      const out = [...names.values()].map((name, i): RecognitionEvent => ({
        type: 'training-skill',
        at: frame.at,
        key: `learned${batch}:${i}`,
        name,
        hintLv: null,
        cost: null,
        acquired: true,
        raw: [name],
      }));
      ctx.debug?.(
        `UmaCapture learned batch=${batch} skills=${out.length} cards=${byCard?.length ?? 'n'} picked=${filled}`,
      );
      names = new Map();
      whole = new Map();
      return out;
    },
  };
}
