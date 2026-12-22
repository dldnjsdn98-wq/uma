/**
 * 턴별 스냅숏: HUD 인식을 턴에 적고(자릿수를 잃은 오독은 버림), 사용자가 고친 칸은 이후 HUD로 덮지 않는다.
 * `replay`가 기록 순서대로 부른다
 */
import type { TrainingEntry, TurnSnapshot } from './session-types.ts';
import { parseMood, parseTrainingDate, STAT_KEYS } from './text.ts';

/** 시기를 읽지 못한 HUD 기록의 턴(표시는 '—'). 나중에 시기를 읽은 턴이 오면 그쪽이 최신이 된다 */
export const UNKNOWN_TURN = 0;

const STAT_MAX = 2000;
/** 직전 값 대비 이 비율 아래로 떨어진 스탯은 잘못 읽은 것으로 본다 */
export const STAT_DROP_MIN = 0.6;
/** 직전 값 대비 이 비율 아래로 떨어진 스킬 Pt는 한 번은 잘못 읽은 것으로 본다(다음 HUD에서도 같으면 받아들임) */
export const SKILL_PT_DROP_MIN = 0.5;
/** 사용자가 고친 스탯: 상한 없이(9999까지) 양수만 */
const cleanUserStat = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) && v > 0 && v <= 9999 ? Math.round(v) : null;
export const cleanStat = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) && v > 0 && v <= STAT_MAX ? Math.round(v) : null;

type Hud = Extract<TrainingEntry, { kind: 'hud' }>;
type SetTurn = Extract<TrainingEntry, { kind: 'set-turn' }>;

export function turnTracker() {
  const turns = new Map<number, TurnSnapshot>();
  let lastTurn: number | null = null;
  // 오독 판정: 직전에 아는 값과, 한 번 버린 낮은 값(다음 HUD에서도 나오면 받아들인다)
  const lastStats: (number | null)[] = [null, null, null, null, null];
  const statPending: (number | null)[] = [null, null, null, null, null];
  let lastPt: number | null = null;
  let ptPending: number | null = null;

  /**
   * 스탯은 육성 안에서 크게 줄지 않는다: 직전에 아는 값의 60% 아래면 자릿수를 잃은 OCR로 보고 버린다(직전 값을 둔다)
   * (실기기 APK 108: 파워 113 → "1")
   * 단, 같은 낮은 값이 다음 HUD에서도 나오면(±3%) 받아들인다: 앞의 높은 값이 오독이었을 수 있다(리뷰 I2: 113 → 1130)
   */
  const acceptStat = (i: number, raw: number | null | undefined, sameTurn: number | null) => {
    const v = cleanStat(raw);
    const known = lastStats[i] ?? null;
    let ok = v != null && (known == null || v >= known * STAT_DROP_MIN);
    if (!ok && v != null) {
      const p = statPending[i];
      if (p != null && Math.abs(v - p) <= Math.max(2, p * 0.03)) ok = true;
      statPending[i] = ok ? null : v;
    } else statPending[i] = null;
    // 잘못 읽은 값은 버리고 같은 턴 값, 없으면 직전에 아는 값
    const out = ok ? v : (sameTurn ?? known);
    if (out != null) lastStats[i] = out;
    return out;
  };

  /**
   * 스킬 Pt: 직전 값의 절반 아래로 떨어지면 자릿수 잃은 오독으로 보고 직전 값(실기기 APK 109: 190 → 6).
   * 스킬을 사면 줄어드는 것은 정상이라, 같은 낮은 값이 다음 HUD에서도 나오면(±10%) 받아들인다
   */
  const acceptPt = (raw: number | null, sameTurn: number | null) => {
    let pt = raw ?? sameTurn;
    if (raw != null && lastPt != null && raw < lastPt * SKILL_PT_DROP_MIN) {
      const again = ptPending != null && Math.abs(raw - ptPending) <= Math.max(5, ptPending * 0.1);
      if (again) ptPending = null;
      else {
        ptPending = raw;
        pt = sameTurn ?? lastPt;
      }
    } else ptPending = null;
    if (pt != null) lastPt = pt;
    return pt;
  };

  const hud = (e: Hud) => {
    const date = parseTrainingDate(e.dateText, lastTurn, e.turnsLeft);
    // 시기를 못 읽어도(실기기 글꼴·위치 차이) 스탯은 남긴다: 직전 턴, 그것도 없으면 0(시기 모름)
    const turn = date?.turn ?? lastTurn ?? UNKNOWN_TURN;
    if (turn !== UNKNOWN_TURN) lastTurn = turn;
    const prev = turns.get(turn);
    const stats = STAT_KEYS.map((_, i) => acceptStat(i, e.stats[i], prev?.stats[i] ?? null));
    const pt = acceptPt(e.skillPt, prev?.skillPt ?? null);
    const ef = prev?.editedFields;
    turns.set(turn, {
      turn,
      dateText: e.dateText ?? prev?.dateText ?? null,
      turnsLeft: e.turnsLeft ?? prev?.turnsLeft ?? null,
      // 사용자가 고친 칸만 그대로(칸별)
      stats: stats.map((v, i) => (ef?.stats[i] ? prev!.stats[i]! : v)),
      skillPt: ef?.skillPt ? prev!.skillPt : pt,
      mood: ef?.mood ? prev!.mood : (parseMood(e.moodText) ?? prev?.mood ?? null),
      energy: e.energy ?? prev?.energy ?? null,
      at: e.at,
      edited: prev?.edited ?? false,
      ...(ef ? { editedFields: ef } : {}),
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
    turns.set(e.turn, {
      ...base,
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
      if (v == null) return;
      lastStats[i] = v;
      statPending[i] = null;
    });
    if (e.skillPt != null) {
      lastPt = e.skillPt;
      ptPending = null;
    }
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
