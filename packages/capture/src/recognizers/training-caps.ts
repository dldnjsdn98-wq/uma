/**
 * 육성 화면의 스탯 아래에 적힌 상한(`/1850`) 읽기(T31 H1). 메인과 훈련 메뉴에 모두 있고, 상승 표시와 겹치지 않는다.
 * 글자 인식 엔진 없이 모양으로만 읽는다. 상한은 이벤트에서만 바뀌므로, 화면에 들어왔거나 턴이 바뀐 뒤 몇 번만 본다.
 */
import { DEBUT_TURN } from '@uma/domain/training';
import { binarizeForOcr, readDigits, resampleRegion, type FrameInfo, type Rect } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { covered, region } from './training-region.ts';
import type { NumberValue } from './training-number.ts';
import { turnChanged, type ReadTurn } from './training-turn.ts';

const CELLS = [0, 1, 2, 3, 4] as const;
/** 상한이 적힌 자리(스탯 칸 대비). 오른쪽 점선과 아래 테두리에 닿지 않는다 */
const PLACE = { y: 1.1, width: 1.02, height: 0.8 };
/** 1,000~2,000대의 네 자리 */
const FOUR_DIGITS = /^[12]\d{3}$/;
/** 처음 보는 값은 이만큼 같게 읽어야 받는다. 아는 값도 새로 들어왔으면 이만큼 읽어야 확인한 것이다 */
const CONFIRMED = 2;
/** 한 번 들어와서 칸마다 읽어 보는 횟수 */
const MAX_TRIES = 6;
/** 번갈아 쓰는 확대 높이. 같은 그림을 같은 방법으로 읽으면 늘 같은 답이라 확인이 되지 않는다 */
const HEIGHTS = [48, 64] as const;

/** 이 프레임의 스탯이 상한까지 얼마나 남았는지. 모르는 칸은 null */
const rooms = new WeakMap<FrameInfo, readonly (number | null)[]>();
/** 그 스탯(0~4)이 상한까지 남은 만큼. 모르면 null. HUD 인식기 뒤에 도는 훈련 메뉴 인식기가 쓴다(D507) */
export const roomOf = ({ info }: AnalyzedFrame, stat: number): number | null =>
  rooms.get(info)?.[stat] ?? null;

interface Cell {
  value: number | null;
  /** 이번에 들어와서 읽은 값 → 횟수 */
  votes: Map<number, number>;
  tries: number;
  done: boolean;
}
const again = (value: number | null): Cell => ({ value, votes: new Map(), tries: 0, done: false });
/**
 * 상한까지 남은 만큼. 스탯은 두 번 이상 같게 읽은 것만, 상한은 이번에 들어와서 그만큼 읽은 것만 쓴다: 앞 턴의 상한은
 * 이벤트로 올랐을 수 있고, 한 번 같게 읽힌 것은 잘못 읽은 것일 수 있다
 */
const roomIn = ({ value: cap, votes }: Cell, { value, agree }: NumberValue): number | null =>
  cap !== null &&
  (votes.get(cap) ?? 0) >= CONFIRMED &&
  value !== null &&
  agree >= CONFIRMED &&
  cap >= value
    ? cap - value
    : null;

/**
 * 다른 육성을 새로 시작했는지: 데뷔 전으로 돌아왔거나 데뷔 전에서 턴이 되돌아갔다. 데뷔까지 남은 턴을 아직 못 읽었으면 턴은 앞의
 * 것이지만 데뷔 전인 것은 안다. 앞의 턴을 모르면 새로 시작한 것으로 보지 않는다
 */
const startedOver = (before: ReadTurn | null, now: ReadTurn): boolean =>
  now.debut &&
  before !== null &&
  before.turn !== null &&
  ((!before.debut && before.turn > DEBUT_TURN) || (now.turn !== null && now.turn < before.turn));

/** 스피드·스태미나·파워·근성·지능의 상한. 못 읽은 칸은 null, 한 칸도 못 읽었으면 undefined */
export function createCapsReader() {
  let cells = CELLS.map(() => again(null));
  let turn: ReadTurn | null = null;
  /** 값은 두고 다시 확인하게 한다 */
  const recheck = () => {
    cells = cells.map((c) => again(c.value));
  };
  const read = async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    now: ReadTurn,
    stats: readonly NumberValue[],
  ): Promise<(number | null)[] | undefined> => {
    if (startedOver(turn, now)) cells = CELLS.map(() => again(null));
    else if (turnChanged(turn?.turn ?? null, now.turn)) recheck();
    turn = now;
    const places = CELLS.map((i): Rect | null => {
      const r = region(frame, `stat${i}`);
      if (!r || cells[i]!.done) return null;
      const at = {
        x: r.x,
        y: r.y + r.height * PLACE.y,
        width: r.width * PLACE.width,
        height: r.height * PLACE.height,
      };
      return covered(frame, at) ? null : at;
    });
    const seen = places.filter((p) => p !== null);
    if (seen.length) {
      // 다섯 칸이 한 줄이라 한 번에 자른다
      const left = Math.min(...seen.map((p) => p.x));
      const right = Math.max(...seen.map((p) => p.x + p.width));
      const { y, height } = seen[0]!;
      const row = await ctx.analyzer.crop(
        frame.info.id,
        { x: left, y, width: right - left, height },
        4096,
      );
      const k = row.width / (right - left);
      for (const [i, p] of places.entries()) {
        if (!p) continue;
        const cell = cells[i]!;
        const width = Math.max(1, Math.round(p.width * k));
        const at = { x: Math.round((p.x - left) * k), y: 0, width, height: row.height };
        const img = {
          width,
          height: row.height,
          data: resampleRegion(row, 4, at, width, row.height),
        };
        const { text, sure } = readDigits(
          binarizeForOcr(img, HEIGHTS[cell.tries % HEIGHTS.length]),
          { slash: true, small: true },
        );
        cell.tries++;
        cell.done = cell.tries >= MAX_TRIES;
        if (!sure || !FOUR_DIGITS.test(text)) continue;
        const value = Number(text);
        const votes = (cell.votes.get(value) ?? 0) + 1;
        cell.votes.set(value, votes);
        if (value !== cell.value && votes < CONFIRMED) continue;
        // 상한은 줄지 않고, 스탯보다 작을 수 없다
        const stat = stats[i];
        if (value < (cell.value ?? 0) || (stat?.agree && value < (stat.value ?? 0))) continue;
        cell.value = value;
        cell.done ||= votes >= CONFIRMED;
      }
    }
    rooms.set(
      frame.info,
      cells.map((c, i) => roomIn(c, stats[i]!)),
    );
    return cells.some((c) => c.value !== null) ? cells.map((c) => c.value) : undefined;
  };
  /** enter = 화면에 새로 들어왔다. 그 프레임의 상한까지 읽지 못하고 그쳐도 잊지 않게, 다른 것을 읽기 전에 부른다 */
  return { enter: recheck, read };
}
