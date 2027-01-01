/**
 * 턴별 스냅숏: HUD 인식을 턴에 적고(자릿수를 잃은 오독은 버림), 사용자가 고친 칸은 이후 HUD로 덮지 않는다.
 * `replay`가 기록 순서대로 부른다
 */
import { mergeCaps, mergeGoal, mergeInfirmary, mergeIsland } from './hud-goal.ts';
import type { TrainingEntry, TurnSnapshot } from './session-types.ts';
import { DEBUT_TURN, isBeforeDebut, parseMood, parseTrainingDate, STAT_KEYS } from './text.ts';

/** 시기를 읽지 못한 HUD 기록의 턴(표시는 '—'). 나중에 시기를 읽은 턴이 오면 그쪽이 최신이 된다 */
export const UNKNOWN_TURN = 0;

const STAT_MAX = 2000;
/** 직전 값 대비 이 비율 아래로 떨어진 스탯은 잘못 읽은 것으로 본다 */
export const STAT_DROP_MIN = 0.6;
/** 직전 값 대비 이 비율 아래로 떨어진 스킬 Pt는 한 번은 잘못 읽은 것으로 본다(다음 HUD에서도 같으면 받아들임) */
export const SKILL_PT_DROP_MIN = 0.5;
/**
 * 한 턴에 이보다 많이 오르지 않는다. 두 배를 넘고 이만큼 넘게 뛴 값은 숫자가 덧붙은 오독일 수 있어 확인한다
 * (실기기 APK 120: 근성 83 → 838, 스태미나 141 → 1411). 여러 턴을 못 읽고 지나갔으면 다음 읽기에서 받아들인다
 */
const JUMP_MIN = 150;
const jumped = (v: number, known: number) => v > known * 2 && v - known > JUMP_MIN;
/** 확인으로 치는 새로 읽은 횟수 */
const AGREED = 2;

/** 턴이 바뀌는 동안 이만큼 안에서 움직였으면 같은 값에서 이어진 것으로 본다 */
const TURN_GAIN_MAX = 100;

/** 한 칸(스탯 하나, 스킬 Pt)의 규칙 */
interface GateRule {
  /** 직전 값 대비 이 비율 아래면 의심한다 */
  dropMin: number;
  /** 옛 기록에서 '같은 값'으로 치는 차이 */
  oldNear: (base: number) => number;
  /** 새로 읽은 값끼리 '그 근처'로 치는 차이 */
  near: (base: number) => number;
  /** 정말로 줄어들 수 있는 값(스킬을 사면 Pt가 준다) */
  canDrop: boolean;
}

/**
 * 크게 바뀐 값을 받아들일지(D108). 인식기는 그림이 그대로면 앞의 글자를 다시 쓰므로, 다음 HUD에 같은 값이 온 것만으로는
 * 확인이 아니다. 새로 읽어 두 번 같았거나(agree), 다음에 다른 값으로 읽혔는데도 그 근처일 때 받아들인다.
 * - agree가 없는 옛 기록, 그리고 직전 값도 한 번 읽었을 뿐이면(첫 값이 오독일 수 있다) 전의 규칙을 쓴다.
 * - Pt는 정말로 줄 수 있어, 자릿수가 같거나 다음 턴에도 낮으면 받아들인다(472 → 100 → 다음 턴 160)
 */
function valueGate(rule: GateRule) {
  let known: number | null = null;
  /** 직전 값을 믿을 수 있는지: 두 번 새로 읽었거나, 다른 값에서 자연스럽게 이어졌다 */
  let trusted = false;
  let pending: { v: number; turn: number } | null = null;

  const confirmed = (v: number, turn: number, agree: number | undefined, last: number) => {
    if (agree !== undefined && agree >= AGREED) return true;
    if (!pending) return false;
    const gap = Math.abs(v - pending.v);
    if (agree === undefined || !trusted) return gap <= rule.oldNear(pending.v);
    const drop = rule.canDrop && v < last;
    if (drop && String(v).length === String(last).length && gap <= rule.oldNear(pending.v))
      return true;
    if (v !== pending.v && gap <= rule.near(pending.v)) return true;
    // 한 자리는 자릿수를 잃은 오독이 많아 다음 턴의 근거로 쓰지 않는다(실기기 APK 109·120: 190 → 6)
    return (
      turn !== pending.turn && pending.v >= 10 && gap <= TURN_GAIN_MAX && (drop || v !== pending.v)
    );
  };

  return {
    known: () => known,
    /** 읽은 값을 받아들이면 true. 아니면 기억해 두고 다음 값과 견준다 */
    accept(v: number, turn: number, agree: number | undefined): boolean {
      const last = known;
      const jump = last != null && jumped(v, last);
      const suspect =
        last != null && (v < last * rule.dropMin || (jump && trusted && agree !== undefined));
      // agree 0은 새로 읽은 값이 아니라 앞에 낸 값이다: 근거로 세지 않는다. 있을 만한 값이면 앞에서 이 턴에 읽은 것이다(D134)
      if (agree === 0 && last != null) {
        if (!suspect) known = v;
        return !suspect;
      }
      if (suspect && !confirmed(v, turn, agree, last)) {
        pending = { v, turn };
        return false;
      }
      trusted =
        (agree ?? 0) >= AGREED ||
        (suspect ? trusted : last != null && !jump && (trusted || v !== last));
      pending = null;
      known = v;
      return true;
    },
    /** 못 읽음: 견주던 값을 잊는다 */
    skip: () => {
      pending = null;
    },
    /** 읽은 값 대신 이 값을 직전 값으로(같은 턴의 값) */
    keep: (v: number) => {
      known = v;
    },
    /** 사용자가 고친 값 */
    set: (v: number) => {
      known = v;
      trusted = true;
      pending = null;
    },
  };
}
/** 사용자가 고친 스탯: 상한 없이(9999까지) 양수만 */
const cleanUserStat = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) && v > 0 && v <= 9999 ? Math.round(v) : null;
export const cleanStat = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) && v > 0 && v <= STAT_MAX ? Math.round(v) : null;

type Hud = Extract<TrainingEntry, { kind: 'hud' }>;
type SetTurn = Extract<TrainingEntry, { kind: 'set-turn' }>;

/** 이 비율 아래로 내려가야 줄었다고 본다(끝자리 오독은 뺀다) */
const DROPPED = 0.97;
/** 잘못 읽은 끝자리가 아니라 정말 줄었는지. 모르는 값이면 아니다 */
export const droppedStat = (was: number | null | undefined, now: number | null): boolean =>
  was != null && now != null && now < was * DROPPED;
/** 새 육성으로 보는 기준: 스탯 5종과 스킬 Pt 가운데 함께 줄어야 하는 수(그중 스탯은 둘 이상) */
export const NEW_RUN_DROPS = 3;

/**
 * 앞의 줄과 견줘 줄 수 없는 값이 여럿 함께 줄었는지(다른 육성). agree 0은 이 화면에서 읽은 값이 아니라 확인을 기다리는
 * 동안(또는 가려진 동안) 낸 앞의 값이므로 줄었는지 아직 모른다: 그 칸에 따라 답이 갈리면 'unsure'(D126)
 */
export function droppedTogether(
  before: Pick<TurnSnapshot, 'stats' | 'skillPt'>,
  hud: Pick<Hud, 'stats' | 'skillPt' | 'agree'>,
  /** 끝낸 육성 뒤에는 스탯 둘만 줄어도 된다(D87) */
  ended = false,
): 'yes' | 'unsure' | 'no' {
  const look = (was: number | null | undefined, now: number | null, agree: number | undefined) =>
    was == null || now == null
      ? 'no'
      : agree === 0
        ? 'unsure'
        : droppedStat(was, now)
          ? 'yes'
          : 'no';
  const stats = before.stats.map((v, i) => look(v, cleanStat(hud.stats[i]), hud.agree?.stats[i]));
  const pt = look(before.skillPt, hud.skillPt, hud.agree?.skillPt);
  const enough = (...as: string[]) => {
    const n = stats.filter((x) => as.includes(x)).length;
    return n >= 2 && (ended || n + Number(as.includes(pt)) >= NEW_RUN_DROPS);
  };
  return enough('yes') ? 'yes' : enough('yes', 'unsure') ? 'unsure' : 'no';
}

export function turnTracker() {
  const turns = new Map<number, TurnSnapshot>();
  let lastTurn: number | null = null;
  // 오독 판정: 칸마다 직전에 아는 값과, 한 번 버린 값
  const statGates = STAT_KEYS.map(() =>
    valueGate({
      dropMin: STAT_DROP_MIN,
      oldNear: (b) => Math.max(2, b * 0.03),
      near: (b) => Math.max(10, b * 0.15),
      canDrop: false,
    }),
  );
  const ptGate = valueGate({
    dropMin: SKILL_PT_DROP_MIN,
    oldNear: (b) => Math.max(5, b * 0.1),
    near: (b) => Math.max(5, b * 0.4),
    canDrop: true,
  });

  /**
   * 데뷔 전에는 시기 글자가 늘 같아 남은 턴으로만 턴을 안다. 못 읽거나 잘못 읽은 턴(실기기 APK 120: 2·6·9를 못 읽음,
   * 10 → 0, 4 → 44, 6 → 9 → 6)으로 헛 줄이 남지 않게, 근거가 약한 줄을 기억해 두고 뒤의 읽기로 지운다(D106)
   */
  const weak = new Set<number>();
  /** 그중 남은 턴을 못 읽어 짐작한 줄 */
  let guessed: number | null = null;
  /** 스킬을 산 뒤의 스킬 Pt를 스킬 화면에서 읽었고(B13), 그 뒤로 육성 화면에서 새로 읽지 못했다 */
  let spent = false;
  /** 이 육성에서 읽은 스탯의 상한 */
  let caps: (number | null)[] | undefined;

  /**
   * 스탯은 육성 안에서 크게 줄지 않는다: 직전에 아는 값의 60% 아래면 자릿수를 잃은 OCR로 보고 버린다(직전 값을 둔다)
   * (실기기 APK 108: 파워 113 → "1"). 크게 뛴 값도 버린다(확인할 길이 없는 옛 기록은 그대로 둔다).
   * 단, 확인된 값은 받아들인다: 앞의 값이 오독이었을 수 있다(리뷰 I2: 113 → 1130)
   */
  const acceptStat = (i: number, e: Hud, turn: number, sameTurn: number | null) => {
    const v = cleanStat(e.stats[i]);
    const gate = statGates[i]!;
    if (v == null) gate.skip();
    else if (gate.accept(v, turn, e.agree?.stats[i])) return v;
    // 잘못 읽은 값은 버리고 같은 턴 값, 없으면 직전에 아는 값
    const out = sameTurn ?? gate.known();
    if (out != null) gate.keep(out);
    return out;
  };

  /**
   * 스킬 Pt: 직전 값의 절반 아래로 떨어지거나 크게 뛰면 오독으로 보고 직전 값(실기기 APK 109: 190 → 6).
   * 스킬을 사면 줄어드는 것은 정상이라 확인된 값은 받아들인다
   */
  /** 산 뒤의 값을 안 다음 육성 화면에서 아직 못 읽었다: 인식기가 앞에서 낸 값이라 사기 전의 것이다 */
  const stalePt = (e: Hud) => spent && !e.learnedPt && e.agree?.skillPt === 0;
  const acceptPt = (e: Hud, turn: number, sameTurn: number | null) => {
    const read = e.skillPt != null;
    if (e.skillPt == null) ptGate.skip();
    else if (!stalePt(e) && ptGate.accept(e.skillPt, turn, e.agree?.skillPt)) {
      spent = !!e.learnedPt;
      return e.skillPt;
    }
    const out = sameTurn ?? (read ? ptGate.known() : null);
    if (out != null) ptGate.keep(out);
    return out;
  };

  /** 마지막 줄보다 나아갔는지(훈련하면 스탯·Pt가 오르고, 쉬면 체력이 바뀐다) */
  const moved = (e: Hud, t: TurnSnapshot) => {
    const known = t.skillPt;
    const rose = (v: number | null) => v != null && known != null && v > known && !jumped(v, known);
    // 이 화면에서 스킬을 샀으면 사기 전에 읽은 값이 올랐어도 나아간 것이다
    const before = spent && e.unspent?.agree === 0 ? null : (e.unspent?.skillPt ?? null);
    return (
      e.stats.some((x, i) => {
        const v = cleanStat(x);
        const known = t.stats[i];
        return v != null && known != null && v > known && !jumped(v, known);
      }) ||
      (!stalePt(e) && rose(e.skillPt)) ||
      rose(before) ||
      (e.energy != null && t.energy != null && Math.abs(e.energy - t.energy) >= 5)
    );
  };

  /** 줄어든 스탯이 있는지(다른 육성을 이어 적는 경우. 사용자가 [되돌리기]를 고름) */
  const dropped = (e: Hud, t: TurnSnapshot) =>
    e.stats.some((x, i) => {
      const v = cleanStat(x);
      const known = t.stats[i];
      return v != null && known != null && v < known;
    });

  const removeWeak = (t: number) => {
    weak.delete(t);
    if (!turns.get(t)?.edited) turns.delete(t);
  };

  /** 데뷔 전 HUD의 턴. read = 남은 턴으로 읽은 턴(못 읽었거나 말이 안 되는 값이면 null) */
  const turnBeforeDebut = (e: Hud, read: number | null): number => {
    const last = lastTurn;
    if (last == null) {
      if (read == null) return UNKNOWN_TURN;
      placeUnknown(e, read);
      weak.add(read);
      return read;
    }
    const row = turns.get(last);
    if (read == null) {
      // 못 읽었는데 값이 나아갔으면 다음 턴으로 짐작한다. 짐작 위에 또 짐작하지는 않는다
      if (!row || guessed === last || last >= DEBUT_TURN || !moved(e, row)) return last;
      guessed = last + 1;
      weak.add(guessed);
      return guessed;
    }
    if (read < last) {
      // 다른 육성을 이어 적는 경우([되돌리기]): 앞 육성의 줄은 약해도 지우지 않는다
      if (row && droppedTogether(row, e) === 'yes') return read;
      // 되돌아갈 수 없다: 약한 줄이 틀렸거나, 이번에 잘못 읽었다
      let top = last;
      while (top > read && weak.has(top)) {
        removeWeak(top);
        top = Math.max(0, ...turns.keys());
      }
      if (top !== last) {
        lastTurn = top || null;
        guessed = null;
        return turnBeforeDebut(e, read);
      }
      // 이번에 잘못 읽었다: 못 읽은 것과 같이 다룬다. 앞 턴의 줄을 이 화면의 값으로 덮지 않는다(D128)
      return row && !dropped(e, row) ? turnBeforeDebut(e, null) : read;
    }
    // 짐작한 줄과 값이 같으면 그 줄이 바로 이 턴이었다: 헛 줄로 남기지 않는다
    if (row && guessed === last && read > last && !moved(e, row) && !dropped(e, row)) {
      removeWeak(last);
      lastTurn = Math.max(0, ...turns.keys()) || null;
      guessed = null;
      return turnBeforeDebut(e, read);
    }
    // 바로 다음 턴으로 이어지면 앞의 줄도 맞다. 건너뛰었으면 아직 모른다
    if (read <= last + 1) {
      weak.delete(last);
      if (row?.guessed) {
        const { guessed: _, ...known } = row;
        turns.set(last, known);
      }
    } else weak.add(read);
    guessed = null;
    return read;
  };

  /** 시기를 모른 채 적은 줄(턴 0)을 처음 안 턴에 맞춘다: 값이 같으면 같은 턴, 나아갔으면 바로 앞 턴 */
  const placeUnknown = (e: Hud, read: number) => {
    const row = turns.get(UNKNOWN_TURN);
    if (!row || !isBeforeDebut(row.dateText)) return;
    turns.delete(UNKNOWN_TURN);
    const turn = moved(e, row) ? read - 1 : read;
    if (turn > UNKNOWN_TURN) turns.set(turn, { ...row, turn });
  };

  const hud = (e: Hud) => {
    const date = parseTrainingDate(e.dateText, lastTurn, e.turnsLeft);
    // 데뷔 전의 첫 '실전'은 데뷔전이다: 시기 글자를 못 알아봐도 그 날로 본다(D372)
    const debutRace =
      !!e.raceDay &&
      !date &&
      lastTurn != null &&
      lastTurn >= DEBUT_TURN - 2 &&
      lastTurn < DEBUT_TURN;
    const before = debutRace || isBeforeDebut(e.dateText);
    // 데뷔 이전의 '실전'(남은 턴 0)은 데뷔전 날이다(D332). 옛 기록의 0은 잘못 읽은 것일 수 있어, 앞 턴이 멀면 믿지 않는다
    const debutDay =
      before &&
      e.turnsLeft === 0 &&
      (!!e.raceDay || lastTurn == null || lastTurn >= DEBUT_TURN - 2);
    const read = debutDay
      ? DEBUT_TURN
      : before
        ? (parseTrainingDate(e.dateText, null, e.turnsLeft)?.turn ?? null)
        : null;
    // 턴은 되돌아갔는데 값은 아직 앞 육성의 것일 수 있다: 확인된 HUD가 같은 key로 다시 온다(D126)
    const at = lastTurn == null ? undefined : turns.get(lastTurn);
    const now = before ? read : (parseTrainingDate(e.dateText, null, e.turnsLeft)?.turn ?? null);
    if (at && now != null && now < at.turn && droppedTogether(at, e) === 'unsure') return;
    // 시기를 못 읽어도(실기기 글꼴·위치 차이) 스탯은 남긴다: 직전 턴, 그것도 없으면 0(시기 모름)
    const turn =
      before && (lastTurn == null || lastTurn <= DEBUT_TURN)
        ? turnBeforeDebut(e, read)
        : (date?.turn ?? lastTurn ?? UNKNOWN_TURN);
    // 턴이 되돌아갔으면 다른 육성을 이어 적는 것일 수 있다: 앞 육성의 상한을 쓰지 않는다
    caps = mergeCaps(e.statCaps, lastTurn != null && turn < lastTurn ? undefined : caps).statCaps;
    if (turn !== UNKNOWN_TURN) lastTurn = turn;
    const prev = turns.get(turn);
    // 사용자가 고친 칸만 그대로(칸별). 오독 판정의 직전 값으로도 쓰지 않는다: 다음 턴의 맞는 값이 버려졌다(D241)
    const ef = prev?.editedFields;
    const stats = STAT_KEYS.map((_, i) =>
      ef?.stats[i] ? prev!.stats[i]! : acceptStat(i, e, turn, prev?.stats[i] ?? null),
    );
    if (e.learnedPt) spent = true;
    const pt = ef?.skillPt ? prev!.skillPt : acceptPt(e, turn, prev?.skillPt ?? null);
    // 데뷔 전의 남은 턴은 턴에서 나온다(0·44처럼 잘못 읽은 값을 보이지 않게)
    const left = !before
      ? e.turnsLeft
      : turn !== UNKNOWN_TURN && turn < DEBUT_TURN
        ? DEBUT_TURN - turn
        : debutDay
          ? 0
          : null;
    /** 이번에 읽은 값도, 이 턴에 앞서 읽은 값도 아니다(잘못 읽은 것으로 보아 버린 때도 앞의 값이다) */
    const held = (
      out: number | null,
      now: number | null | undefined,
      agree: number | undefined,
      before: number | null | undefined,
      was: boolean | undefined,
    ) => out != null && (now == null || agree === 0 || now !== out) && (before == null || !!was);
    const carried = {
      stats: stats.map(
        (v, i) =>
          !ef?.stats[i] &&
          held(
            v,
            cleanStat(e.stats[i]),
            e.agree?.stats[i],
            prev?.stats[i],
            prev?.carried?.stats[i],
          ),
      ),
      skillPt:
        !ef?.skillPt &&
        held(pt, e.skillPt, e.agree?.skillPt, prev?.skillPt, prev?.carried?.skillPt),
    };
    // 시기를 못 읽었거나 이 턴에 남은 턴을 읽은 적이 있으면, '실전'은 다음 턴의 것일 수 있다
    const raceDay =
      !e.turnsLeft && !prev?.turnsLeft && ((!!e.raceDay && !!e.dateText) || !!prev?.raceDay);
    turns.set(turn, {
      turn,
      dateText: e.dateText ?? prev?.dateText ?? null,
      turnsLeft: left ?? prev?.turnsLeft ?? null,
      stats,
      skillPt: pt,
      mood: ef?.mood ? prev!.mood : (parseMood(e.moodText) ?? prev?.mood ?? null),
      energy: e.energy ?? prev?.energy ?? null,
      ...mergeGoal(e.goal, prev?.goal),
      ...mergeIsland(e.islandMain, prev?.islandMain),
      ...(caps ? { statCaps: caps } : {}),
      ...mergeInfirmary(e.infirmary, prev?.infirmary),
      at: e.at,
      ...(raceDay ? { raceDay: true as const } : {}),
      ...(carried.skillPt || carried.stats.includes(true) ? { carried } : {}),
      edited: prev?.edited ?? false,
      ...(ef ? { editedFields: ef } : {}),
      ...(guessed === turn ? { guessed: true as const } : {}),
    });
  };

  /** 사용자가 그 턴의 값을 고침(빈 칸은 그대로) */
  const edit = (e: SetTurn) => {
    const base: TurnSnapshot = turns.get(e.turn) ?? {
      turn: e.turn,
      dateText: null,
      turnsLeft: null,
      stats: [null, null, null, null, null],
      skillPt: null,
      mood: null,
      energy: null,
      ...(caps && (lastTurn == null || e.turn >= lastTurn) ? { statCaps: caps } : {}),
      at: e.at,
      edited: false,
    };
    // 사용자 값은 상한 2000을 적용하지 않는다(한국 서버 상한 미확인, 사용자가 본 값). 0 이하·숫자 아님만 버린다
    const userStats = STAT_KEYS.map((_, i) => cleanUserStat(e.stats?.[i]));
    const was = base.editedFields ?? {
      stats: [false, false, false, false, false],
      skillPt: false,
      mood: false,
    };
    const { carried: held, ...kept } = base;
    const carried = held && {
      stats: held.stats.map((x, i) => x && userStats[i] == null),
      skillPt: held.skillPt && e.skillPt === undefined,
    };
    turns.set(e.turn, {
      ...kept,
      ...(carried && (carried.skillPt || carried.stats.includes(true)) ? { carried } : {}),
      stats: STAT_KEYS.map((_, i) => userStats[i] ?? base.stats[i] ?? null),
      skillPt: e.skillPt !== undefined ? e.skillPt : base.skillPt,
      mood: e.mood !== undefined ? e.mood : base.mood,
      edited: true,
      editedFields: {
        stats: was.stats.map((x, i) => x || userStats[i] != null),
        skillPt: was.skillPt || e.skillPt !== undefined,
        mood: was.mood || e.mood !== undefined,
      },
    });
    // 가장 늦은 턴을 고쳤으면 오독 판정 기준(직전 값)도 고친 값으로(리뷰 I2: 1130을 113으로 고쳐도 이후 120이 버려졌다)
    if (lastTurn != null && e.turn < lastTurn) return;
    userStats.forEach((v, i) => {
      if (v != null) statGates[i]!.set(v);
    });
    if (e.skillPt != null) ptGate.set(e.skillPt);
  };

  return {
    hud,
    edit,
    /** 시기를 읽은 마지막 턴(없으면 null) */
    lastTurn: () => lastTurn,
    /** 턴 순 */
    list: () => [...turns.values()].sort((a, b) => a.turn - b.turn),
  };
}
