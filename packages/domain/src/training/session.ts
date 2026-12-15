/**
 * 육성 세션 상태(TRN-01~06): **이벤트 소싱**. 인식 결과와 사용자 수정을 모두 기록(entry)으로 남기고,
 * 상태는 기록을 처음부터 다시 접어서(replay) 만든다. 그래서 인식이 늦거나 틀려도 기록을 고치면(거절·수정)
 * 언제든 같은 상태로 돌아온다.
 *
 * 규칙
 * - 모든 기록은 key를 가진다. 같은 key의 자동 기록이 다시 오면 **갱신**이다(표가 더 모인 인식 결과):
 *   처음 자리(순서)는 그대로 두고 내용만 바꾼다.
 * - `reject`는 key로 자동 기록을 무시한다(오인식). 다시 살리려면 `restore`.
 * - 힌트 Lv = 가장 최근의 절대값(스킬 화면에서 본 Lv·사용자 지정) + 그 뒤에 오른 단계 합.
 * - 이벤트 발생 체크는 기록 순서대로: 자동 인식은 켜고, 사용자 표시는 켜거나 끈다.
 * - OCR 원문은 기록에 그대로 두고, id 대조는 상태 계산 때 대조표(ctx)로 한다(데이터가 늦게 와도 다시 계산).
 */
import { matchEventTitle, type EventIndex, type SkillDictionary } from './catalog.ts';
import type { MyEventIndex } from './my-events.ts';
import {
  parseHintText,
  parseMood,
  parseTrainingDate,
  STAT_KEYS,
  type Mood,
  type StatValues,
} from './text.ts';

/** 덱(TRN-01). id는 카탈로그 id(카드·서포트), 모르면 null */
export interface TrainingDeck {
  scenario: string | null;
  trainee: string | null;
  /** 서포트 6칸 */
  supports: (string | null)[];
  /** 부모 2칸(카드 id) */
  parents: (string | null)[];
}

export const EMPTY_DECK: TrainingDeck = {
  scenario: null,
  trainee: null,
  supports: [null, null, null, null, null, null],
  parents: [null, null],
};

export interface FactorRead {
  name: string | null;
  stars: 1 | 2 | 3 | null;
  color: 'blue' | 'red' | 'green' | 'white' | null;
  conflict: boolean;
}

/** 기록 하나. auto = 화면 인식, 나머지는 사용자 */
export type TrainingEntryBody =
  // ── 자동(화면 인식) ──
  | {
      kind: 'hud';
      dateText: string | null;
      turnsLeft: number | null;
      stats: StatValues;
      skillPt: number | null;
      moodText: string | null;
      energy: number | null;
    }
  | { kind: 'event'; title: string | null; choices: readonly string[] }
  | { kind: 'hint'; text: string | null }
  | {
      kind: 'skill-seen';
      name: string | null;
      hintLv: number | null;
      cost: number | null;
      /** 습득 화면에서 '획득'으로 보였는지(모르면 생략) */
      acquired?: boolean | null;
    }
  | { kind: 'deck-seen'; deck: Partial<TrainingDeck> }
  | ({ kind: 'factor' } & FactorRead)
  // ── 사용자 ──
  | { kind: 'deck'; deck: Partial<TrainingDeck> }
  | { kind: 'reject'; target: string }
  | { kind: 'restore'; target: string }
  /** 힌트 Lv 지정(0 = 표에서 뺌) */
  | { kind: 'set-hint'; skillId: string; hintLv: number }
  /** 이벤트 발생 표시 켜기·끄기 */
  | { kind: 'mark-event'; eventId: string; seen: boolean }
  /** 자동 이벤트 기록의 대조 결과를 고침(null = 대조 안 함) */
  | { kind: 'assign-event'; target: string; eventId: string | null }
  /** 힌트 기록의 스킬을 고침 */
  | { kind: 'assign-hint'; target: string; skillId: string | null }
  /** 스킬 획득 직접 체크·해제(null = 직접 값을 지우고 인식 값으로) */
  | { kind: 'set-acquired'; skillId: string; acquired: boolean | null }
  /** 부모 칸(0·1)에 인자 평가 개체를 연결(null = 연결 끊기). 연결이 있을 때만 흰 인자를 보인다 */
  | { kind: 'link-parent'; slot: 0 | 1; individualId: string | null }
  /** 그 턴의 값 고치기(빈 칸은 그대로) */
  | {
      kind: 'set-turn';
      turn: number;
      stats?: StatValues;
      skillPt?: number | null;
      mood?: Mood | null;
    }
  | { kind: 'end' };

export type TrainingEntry = TrainingEntryBody & {
  /** 기록 순번(세션 안에서 증가) */
  seq: number;
  /** 같은 key의 자동 기록은 갱신 */
  key: string;
  /** 시각(ms) */
  at: number;
};

export const AUTO_KINDS: ReadonlySet<TrainingEntryBody['kind']> = new Set([
  'hud',
  'event',
  'hint',
  'skill-seen',
  'deck-seen',
  'factor',
]);

export const isAuto = (e: Pick<TrainingEntry, 'kind'>): boolean => AUTO_KINDS.has(e.kind);

export interface TurnSnapshot {
  turn: number;
  /** 시기 원문 */
  dateText: string | null;
  turnsLeft: number | null;
  stats: (number | null)[];
  skillPt: number | null;
  mood: Mood | null;
  energy: number | null;
  at: number;
  /** 사용자가 고친 칸이 있으면 true */
  edited: boolean;
  /**
   * 고친 칸(칸별): 고친 칸만 이후 HUD를 받지 않는다(리뷰 I2: 턴 단위면 한 칸만 고쳐도 나머지가 굳었다).
   * stats[i]·skillPt·mood
   */
  editedFields?: { stats: boolean[]; skillPt: boolean; mood: boolean };
}

export interface HintState {
  skillId: string;
  hintLv: number;
  /** 힌트를 준 이벤트 id(아는 것만) */
  sources: string[];
  /** 애매한 대조(사용자 확인 필요) */
  uncertain: boolean;
  /** 사용자가 Lv를 지정했으면 true */
  manual: boolean;
}

/** 대조하지 못한 인식 기록(확인 필요) */
export interface Unresolved {
  key: string;
  kind: 'event' | 'hint' | 'skill-seen';
  text: string;
  at: number;
}

export interface SeenEvent {
  eventId: string;
  at: number;
  /** 자동 기록 key(사용자 표시면 null) */
  key: string | null;
}

export interface CurrentEvent {
  key: string;
  eventId: string | null;
  title: string | null;
  choices: readonly string[];
  at: number;
  /** 데이터에서 못 찾고 내 이벤트 기록(TRN-10)으로 맞춘 기록 id */
  myEventId?: string | null;
  /** 이 이벤트가 떠 있는 동안 읽은 결과 문구("…의 힌트 Lv이 N 올랐다" 등). 저장 초안에 쓴다 */
  results?: string[];
}

export interface TrainingState {
  deck: TrainingDeck;
  /** 턴 순 */
  turns: TurnSnapshot[];
  /** 스킬 id → 힌트 */
  hints: Record<string, HintState>;
  /** 이벤트 id → 발생 */
  seen: Record<string, SeenEvent>;
  current: CurrentEvent | null;
  factors: (FactorRead & { key: string })[];
  unresolved: Unresolved[];
  /** 무시한(거절한) 자동 기록 key */
  rejected: string[];
  ended: boolean;
  /** 스킬 id → 획득(직접 체크가 인식보다 우선) */
  acquired: Record<string, AcquiredState>;
  /** 부모 칸 → 연결한 인자 평가 개체 id(사용자가 직접 연결했을 때만) */
  parentLinks: [string | null, string | null];
}

export interface AcquiredState {
  acquired: boolean;
  /** 사용자가 직접 체크·해제함 */
  manual: boolean;
}

export interface TrainingContext {
  events?: EventIndex | null;
  skills?: SkillDictionary | null;
  /** 내 이벤트 기록(TRN-10): 데이터에서 못 찾은 제목을 다음으로 대조한다 */
  myEvents?: MyEventIndex | null;
}

/** 시기를 읽지 못한 HUD 기록의 턴(표시는 '—'). 나중에 시기를 읽은 턴이 오면 그쪽이 최신이 된다 */
export const UNKNOWN_TURN = 0;

/** 같은 key 자동 기록은 처음 자리에 최신 내용으로(갱신), 사용자 기록은 그대로 */
export function compactLog(entries: readonly TrainingEntry[]): TrainingEntry[] {
  const pos = new Map<string, number>();
  const out: TrainingEntry[] = [];
  for (const e of [...entries].sort((a, b) => a.seq - b.seq)) {
    if (isAuto(e)) {
      const i = pos.get(e.key);
      if (i !== undefined) {
        out[i] = { ...e, seq: out[i]!.seq };
        continue;
      }
      pos.set(e.key, out.length);
    }
    out.push(e);
  }
  return out;
}

const STAT_MAX = 2000;
/** 직전 값 대비 이 비율 아래로 떨어진 스탯은 잘못 읽은 것으로 본다 */
export const STAT_DROP_MIN = 0.6;
/** 직전 값 대비 이 비율 아래로 떨어진 스킬 Pt는 한 번은 잘못 읽은 것으로 본다(다음 HUD에서도 같으면 받아들임) */
export const SKILL_PT_DROP_MIN = 0.5;
/** 사용자가 고친 스탯: 상한 없이(9999까지) 양수만 */
const cleanUserStat = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) && v > 0 && v <= 9999 ? Math.round(v) : null;
const cleanStat = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) && v > 0 && v <= STAT_MAX ? Math.round(v) : null;

/** 같은 힌트 결과를 다시 읽은 것으로 보는 간격(ms). 같은 턴·같은 스킬·같은 +n일 때만 */
export const HINT_REPEAT_MS = 30_000;

/** 기록 → 상태(처음부터 다시 접기) */
export function replay(
  entries: readonly TrainingEntry[],
  ctx: TrainingContext = {},
): TrainingState {
  const log = compactLog(entries);
  // 거절·복원: key별 마지막 사용자 판단
  const rejected = new Set<string>();
  for (const e of log) {
    if (e.kind === 'reject') rejected.add(e.target);
    else if (e.kind === 'restore') rejected.delete(e.target);
  }
  const eventAssign = new Map<string, string | null>();
  const hintAssign = new Map<string, string | null>();
  for (const e of log) {
    if (e.kind === 'assign-event') eventAssign.set(e.target, e.eventId);
    if (e.kind === 'assign-hint') hintAssign.set(e.target, e.skillId);
  }

  const deck: TrainingDeck = {
    ...EMPTY_DECK,
    supports: [...EMPTY_DECK.supports],
    parents: [...EMPTY_DECK.parents],
  };
  const turns = new Map<number, TurnSnapshot>();
  const hints = new Map<string, HintState>();
  const seen = new Map<string, SeenEvent>();
  const unresolved: Unresolved[] = [];
  const factors = new Map<string, FactorRead & { key: string }>();
  let current: CurrentEvent | null = null;
  let ended = false;
  let lastTurn: number | null = null;
  const acquired = new Map<string, AcquiredState>();
  const parentLinks: [string | null, string | null] = [null, null];
  const lastStats: (number | null)[] = [null, null, null, null, null];
  let lastPt: number | null = null;
  const statPending: (number | null)[] = [null, null, null, null, null];
  let ptPending: number | null = null;
  // 같은 결과 창을 두 번 읽은 힌트(OCR 원문이 조금 달라 key가 다름)를 한 번으로: 직전 자동 힌트와 스킬·+n·턴이 같고 가까우면 건너뜀
  let lastHint: { skillId: string; delta: number; turn: number | null; at: number } | null = null;

  const mergeDeck = (d: Partial<TrainingDeck>, fillOnly: boolean) => {
    const put = <T>(cur: T | null, v: T | null | undefined) =>
      v === undefined ? cur : fillOnly && cur != null ? cur : (v ?? cur);
    deck.scenario = put(deck.scenario, d.scenario);
    deck.trainee = put(deck.trainee, d.trainee);
    d.supports?.forEach((v, i) => {
      if (i < 6) deck.supports[i] = put(deck.supports[i] ?? null, v);
    });
    d.parents?.forEach((v, i) => {
      if (i < 2) deck.parents[i] = put(deck.parents[i] ?? null, v);
    });
  };

  const hint = (skillId: string) => {
    let h = hints.get(skillId);
    if (!h) {
      h = { skillId, hintLv: 0, sources: [], uncertain: false, manual: false };
      hints.set(skillId, h);
    }
    return h;
  };

  for (const e of log) {
    if (isAuto(e) && rejected.has(e.key)) continue;
    switch (e.kind) {
      case 'hud': {
        const date = parseTrainingDate(e.dateText, lastTurn, e.turnsLeft);
        // 시기를 못 읽어도(실기기 글꼴·위치 차이) 스탯은 남긴다: 직전 턴, 그것도 없으면 0(시기 모름)
        const turn: number = date?.turn ?? lastTurn ?? UNKNOWN_TURN;
        if (turn !== UNKNOWN_TURN) lastTurn = turn;
        const prev = turns.get(turn);
        // 스탯은 육성 안에서 크게 줄지 않는다: 직전에 아는 값의 60% 아래면 자릿수를 잃은 OCR로 보고 버린다(직전 값을 둔다)
        // (실기기 APK 108: 파워 113 → "1")
        // 단, 같은 낮은 값이 다음 HUD에서도 나오면(±3%) 받아들인다: 앞의 높은 값이 오독이었을 수 있다(리뷰 I2: 113 → 1130)
        const stats = STAT_KEYS.map((_, i) => {
          const v = cleanStat(e.stats[i]);
          const known = lastStats[i];
          let ok = v != null && (known == null || v >= known * STAT_DROP_MIN);
          if (!ok && v != null) {
            const p = statPending[i];
            if (p != null && Math.abs(v - p) <= Math.max(2, p * 0.03)) ok = true;
            statPending[i] = ok ? null : v;
          } else statPending[i] = null;
          // 잘못 읽은 값은 버리고 같은 턴 값, 없으면 직전에 아는 값
          return ok ? v : (prev?.stats[i] ?? known ?? null);
        });
        stats.forEach((v, i) => {
          if (v != null) lastStats[i] = v;
        });
        // 스킬 Pt: 직전 값의 절반 아래로 떨어지면 자릿수 잃은 오독으로 보고 직전 값(실기기 APK 109: 190 → 6).
        // 스킬을 사면 줄어드는 것은 정상이라, 같은 낮은 값이 다음 HUD에서도 나오면(±10%) 받아들인다
        let pt = e.skillPt ?? prev?.skillPt ?? null;
        if (e.skillPt != null && lastPt != null && e.skillPt < lastPt * SKILL_PT_DROP_MIN) {
          const again =
            ptPending != null && Math.abs(e.skillPt - ptPending) <= Math.max(5, ptPending * 0.1);
          if (again) ptPending = null;
          else {
            ptPending = e.skillPt;
            pt = prev?.skillPt ?? lastPt;
          }
        } else ptPending = null;
        if (pt != null) lastPt = pt;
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
        break;
      }
      case 'set-turn': {
        const prev = turns.get(e.turn);
        const base: TurnSnapshot = prev ?? {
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
        const editedFields = {
          stats: was.stats.map((x, i) => x || userStats[i] != null),
          skillPt: was.skillPt || e.skillPt !== undefined,
          mood: was.mood || e.mood !== undefined,
        };
        const nextStats = STAT_KEYS.map((_, i) => userStats[i] ?? base.stats[i] ?? null);
        const nextPt = e.skillPt !== undefined ? e.skillPt : base.skillPt;
        turns.set(e.turn, {
          ...base,
          stats: nextStats,
          skillPt: nextPt,
          mood: e.mood !== undefined ? e.mood : base.mood,
          edited: true,
          editedFields,
        });
        // 가장 늦은 턴을 고쳤으면 오독 판정 기준(직전 값)도 고친 값으로(리뷰 I2: 1130을 113으로 고쳐도 이후 120이 버려졌다)
        if (lastTurn == null || e.turn >= lastTurn) {
          userStats.forEach((v, i) => {
            if (v != null) {
              lastStats[i] = v;
              statPending[i] = null;
            }
          });
          if (e.skillPt != null) {
            lastPt = e.skillPt;
            ptPending = null;
          }
        }
        break;
      }
      case 'event': {
        let eventId: string | null = null;
        if (eventAssign.has(e.key)) eventId = eventAssign.get(e.key)!;
        else if (ctx.events) {
          const cands = matchEventTitle(ctx.events, e.title);
          // 같은 제목(연속 이벤트 단계)이면 아직 안 본 가장 이른 단계, 같은 기록이 이미 본 것이면 그것
          const pick =
            cands.find((c) => seen.get(c.id)?.key === e.key) ??
            [...cands]
              .sort(
                (a, b) =>
                  (ctx.events!.byId(a.id)!.event.step ?? 0) -
                  (ctx.events!.byId(b.id)!.event.step ?? 0),
              )
              .find((c) => !seen.has(c.id)) ??
            cands[0];
          eventId = pick?.id ?? null;
        }
        // 데이터 → 내 기록 순. 사용자가 '대조 안 함'으로 고친 기록은 내 기록으로도 맞추지 않는다
        const myEventId =
          !eventId && !eventAssign.has(e.key) && ctx.myEvents
            ? (ctx.myEvents.match(e.title, { scenarioId: deck.scenario, trainee: deck.trainee })
                ?.event.id ?? null)
            : null;
        // 같은 기록의 갱신이면 받아 둔 결과 문구는 이어 간다
        const results: string[] = current?.key === e.key ? (current.results ?? []) : [];
        current = {
          key: e.key,
          eventId,
          title: e.title,
          choices: e.choices,
          at: e.at,
          myEventId,
          results,
        };
        if (eventId) {
          if (!seen.has(eventId)) seen.set(eventId, { eventId, at: e.at, key: e.key });
        } else if (e.title && !myEventId)
          unresolved.push({ key: e.key, kind: 'event', text: e.title, at: e.at });
        break;
      }
      case 'mark-event':
        if (e.seen) seen.set(e.eventId, { eventId: e.eventId, at: e.at, key: null });
        else seen.delete(e.eventId);
        break;
      case 'hint': {
        if (current && e.text && !current.results?.includes(e.text))
          current.results = [...(current.results ?? []), e.text];
        const parsed = parseHintText(e.text);
        let skillId: string | null = null;
        let uncertain = false;
        if (hintAssign.has(e.key)) skillId = hintAssign.get(e.key)!;
        else if (parsed && ctx.skills) {
          const m = ctx.skills.match(parsed.name);
          skillId = m?.skill.id ?? null;
          uncertain = !!m && (m.ambiguous || m.score < 0.85);
        }
        if (!skillId) {
          if (e.text) unresolved.push({ key: e.key, kind: 'hint', text: e.text, at: e.at });
          break;
        }
        const delta = parsed?.delta ?? 1;
        if (!hintAssign.has(e.key)) {
          const dup =
            lastHint &&
            lastHint.skillId === skillId &&
            lastHint.delta === delta &&
            lastHint.turn === lastTurn &&
            Math.abs(e.at - lastHint.at) <= HINT_REPEAT_MS;
          lastHint = { skillId, delta, turn: lastTurn, at: e.at };
          if (dup) break;
        }
        const h = hint(skillId);
        h.hintLv = Math.min(5, h.hintLv + delta);
        h.uncertain ||= uncertain;
        if (current?.eventId && !h.sources.includes(current.eventId))
          h.sources.push(current.eventId);
        break;
      }
      case 'skill-seen': {
        lastHint = null;
        if (e.name && e.acquired != null) {
          const a = ctx.skills?.match(e.name);
          if (a && !a.ambiguous && !acquired.get(a.skill.id)?.manual)
            acquired.set(a.skill.id, { acquired: e.acquired, manual: false });
        }
        if (!e.name || e.hintLv == null) break;
        const m = ctx.skills?.match(e.name);
        if (!m) {
          unresolved.push({ key: e.key, kind: 'skill-seen', text: e.name, at: e.at });
          break;
        }
        const h = hint(m.skill.id);
        h.hintLv = Math.min(5, Math.max(0, e.hintLv));
        h.uncertain = m.ambiguous || m.score < 0.85;
        break;
      }
      case 'set-acquired':
        if (e.acquired == null) acquired.delete(e.skillId);
        else acquired.set(e.skillId, { acquired: e.acquired, manual: true });
        break;
      case 'link-parent':
        if (e.slot === 0 || e.slot === 1) parentLinks[e.slot] = e.individualId;
        break;
      case 'set-hint': {
        const h = hint(e.skillId);
        h.hintLv = Math.min(5, Math.max(0, Math.round(e.hintLv)));
        h.manual = true;
        h.uncertain = false;
        break;
      }
      case 'deck-seen':
        mergeDeck(e.deck, true);
        break;
      case 'deck':
        mergeDeck(e.deck, false);
        break;
      case 'factor':
        factors.set(e.key, {
          key: e.key,
          name: e.name,
          stars: e.stars,
          color: e.color,
          conflict: e.conflict,
        });
        break;
      case 'end':
        ended = true;
        break;
      default:
        break;
    }
  }

  return {
    deck,
    turns: [...turns.values()].sort((a, b) => a.turn - b.turn),
    hints: Object.fromEntries([...hints].filter(([, h]) => h.hintLv > 0)),
    seen: Object.fromEntries(seen),
    current,
    factors: [...factors.values()],
    unresolved: unresolved.filter((u) => !rejected.has(u.key)),
    rejected: [...rejected],
    ended,
    acquired: Object.fromEntries(acquired),
    parentLinks,
  };
}

/** 기록을 하나 더한 상태(= replay(log + entry)). 기록 배열과 상태를 함께 돌려준다 */
export function reduce(
  log: readonly TrainingEntry[],
  entry: TrainingEntry,
  ctx: TrainingContext = {},
): { log: TrainingEntry[]; state: TrainingState } {
  const next = compactLog([...log, entry]);
  return { log: next, state: replay(next, ctx) };
}

/** 다음 기록 순번 */
export const nextSeq = (log: readonly TrainingEntry[]): number =>
  log.reduce((m, e) => Math.max(m, e.seq), 0) + 1;

/** 마지막 턴 스냅숏(현재 상황) */
export const latestTurn = (s: TrainingState): TurnSnapshot | null => s.turns.at(-1) ?? null;

/** 새 육성으로 보는 기준: 턴이 이만큼 이상 되돌아가고 **그리고** 스탯 합이 이 비율 아래로 떨어질 때 */
export const NEW_RUN_TURN_BACK = 3;
export const NEW_RUN_STAT_RATIO = 0.85;
/** 위 조건이 이만큼 연속한 HUD에서 맞아야 새 육성으로 넘어간다(부르는 쪽이 센다) */
export const NEW_RUN_FRAMES = 2;

/**
 * 들어온 HUD가 지금 세션과 다른(새) 육성의 근거인지. 육성 안에서 턴은 되돌아가지 않고 스탯 합은 크게 줄지 않는다.
 * 근거 하나로는 넘어가지 않는다: 턴 되돌아감 **과** 스탯 합 감소가 함께 있어야 한다(둘 중 하나를 모르면 아니다).
 * 실기기 APK 108: 새 육성을 같은 세션에 이어 적음 → 도입. APK 109: 트레이닝 화면의 남은 턴 0 오독 하나로 가짜 새 육성 → 두 근거로 좁힘
 */
export function isNewRun(
  state: TrainingState,
  hud: Extract<TrainingEntryBody, { kind: 'hud' }>,
): boolean {
  const last = state.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last) return false;
  const date = parseTrainingDate(hud.dateText, null, hud.turnsLeft);
  if (!date || date.turn > last.turn - NEW_RUN_TURN_BACK) return false;
  const sum = (v: readonly (number | null | undefined)[]) =>
    v.length === 5 && v.every((x) => x != null && x > 0)
      ? (v as number[]).reduce((a, b) => a + b, 0)
      : null;
  const before = sum(last.stats);
  const now = sum(hud.stats.map((x) => cleanStat(x)));
  return before != null && now != null && now < before * NEW_RUN_STAT_RATIO;
}
