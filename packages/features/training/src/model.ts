/**
 * 화면용 순수 계산: 선택지 요약 문장, 오버레이 내용(직렬화 가능한 값), 기록 요약, 목표 등급.
 * DOM·저장소 없음(단위 테스트 대상). 오버레이 창과 안드로이드 버블(T19)이 같은 OverlaySnapshot을 그린다.
 */
import {
  matchEventTitle,
  parseHintText,
  parseTrainingDate,
  type TrainingEntryBody,
  hintRows,
  latestTurn,
  remainingEvents,
  summarizeChoice,
  type ChoiceSummary,
  type EventIndex,
  type EventOwner,
  type Range,
  type SkillDictionary,
  type TrainingState,
  parentSkillFactors,
  parentSkillRows,
  supportSkillRows,
  traineeSkillRows,
  type CardSkills,
  type DeckSkillRow,
  type DeckSlotRef,
  type FactorLike,
  type SupportSkills,
  type MyEventIndex,
} from '@uma/domain/training';
import { kstDate } from '@uma/core';
import { activeGimmicks, timingLabel, type MergedGimmick } from '@uma/domain/guides';
import type { GoalProfile, SkillGrade } from '@uma/schema/goal';
import { m } from './messages.ts';
import type { SessionSummary } from './store.ts';

const STAT_LABEL: Record<string, string> = {
  speed: '스피드',
  stamina: '스태미나',
  power: '파워',
  guts: '근성',
  wit: '지능',
  all: '전 스탯',
  random: '랜덤 스탯',
  lastTrained: '직전 훈련 스탯',
};

const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
export const rangeText = (r: Range): string =>
  r.min === r.max ? signed(r.min) : `${signed(r.min)}~${signed(r.max)}`;

/** 선택지 결과 → 짧은 문장 목록("스피드 +10", "체력 -20~-5", "힌트 외장 탱크 Lv1") */
export function describeChoice(s: ChoiceSummary): string[] {
  const out: string[] = [];
  for (const [k, r] of Object.entries(s.stats))
    if (r) out.push(`${STAT_LABEL[k] ?? k} ${rangeText(r)}`);
  if (s.energy) out.push(`체력 ${rangeText(s.energy)}`);
  if (s.maxEnergy) out.push(`최대 체력 ${rangeText(s.maxEnergy)}`);
  if (s.mood) out.push(`의욕 ${rangeText(s.mood)}`);
  if (s.skillPt) out.push(`스킬 Pt ${rangeText(s.skillPt)}`);
  if (s.bond) out.push(`우정도 ${rangeText(s.bond)}`);
  for (const h of s.hints) out.push(`힌트 ${h.name}${h.hintLv ? ` Lv${h.hintLv}` : ''}`);
  for (const st of s.statuses) out.push(`${st.gain ? '' : '해소: '}${st.name}`);
  if (s.chainEnd) out.push(m.helper.chainEnd);
  return out;
}

/** 목표 프로필의 스킬 등급(없으면 null) */
export function gradeOf(profile: GoalProfile | null, skillId: string | null): SkillGrade | null {
  if (!profile || !skillId) return null;
  const i = profile.index[skillId];
  return i == null ? null : (profile.skills[i]?.grade ?? null);
}

export const isImportant = (g: SkillGrade | null): boolean => g === 'required' || g === 'core';

/** 시기 표시: 턴 번호 → "클래식 4월 후반" */
export function turnLabel(turn: number | null | undefined): string | null {
  if (turn == null || turn <= 0) return null;
  if (turn > 72) return `${m.years[3]} ${turn - 72}`;
  const y = Math.floor((turn - 1) / 24);
  const mo = Math.floor(((turn - 1) % 24) / 2) + 1;
  return `${m.years[y]} ${mo}월 ${(turn - 1) % 2 ? '후반' : '전반'}`;
}

export interface OwnerLabelSource {
  support(id: string): string | undefined;
  card(id: string): string | undefined;
}

export function ownerLabel(owner: EventOwner, names: OwnerLabelSource | null): string {
  if (owner.kind === 'common') return m.events.common;
  if (owner.kind === 'chara') return names?.card(owner.id) ?? m.events.chara;
  return names?.support(owner.id) ?? m.unknownCard;
}

/** 오버레이에 보내는 값(직렬화 가능). 버전이 바뀌면 v를 올린다 */
export interface OverlaySnapshot {
  v: 1;
  live: 'off' | 'on' | 'paused';
  turn: {
    label: string | null;
    stats: (number | null)[];
    skillPt: number | null;
    mood: string | null;
    energy: number | null;
    turnsLeft: number | null;
  } | null;
  /** 지금 이벤트 화면이 떠 있으면 선택지 결과 */
  event: {
    title: string;
    /** 내 이벤트 기록(TRN-10)으로 맞춘 이벤트 */
    mine?: boolean;
    choices: { label: string; effects: string[]; important: boolean }[];
  } | null;
  /** 최근에 오른 힌트(최대 6) */
  hints: { name: string; lv: number; important: boolean; uncertain: boolean }[];
  /** 서포트 카드별 남은 이벤트 */
  remaining: { label: string; remaining: number; total: number; important: number }[];
  attribution: string | null;
  /** 개발용 진단 한 줄(설정 '개발 중 기능'일 때만, 숫자·이름만). 없으면 생략 */
  diag?: string | null;
  /** 덱 칸(TRN-09): 육성마·서포트·부모. 누르면 그 칸의 스킬(보기만, 체크는 앱 창에서). 빈 칸은 뺀다 */
  deck?: OverlayDeckSlot[];
  /** 지금 기믹 시점인 공략 카드(TRN-08). 시점이 아니면 생략 */
  gimmicks?: GimmickCard[];
  /** 이벤트 화면인데 데이터·내 기록 어디에도 없는 이벤트(TRN-10 [이 이벤트 저장] 대상). 없으면 생략 */
  unknownEvent?: { title: string };
}

export interface OverlayDeckSlot {
  kind: 'trainee' | 'support' | 'parent';
  label: string;
  /** null = 부모 인자 정보 없음(연결 안 함) */
  skills: { name: string; lv: number; acquired: boolean; important: boolean }[] | null;
}

export interface SnapshotInput {
  state: TrainingState | null;
  live: OverlaySnapshot['live'];
  eventOnScreen: boolean;
  events: EventIndex | null;
  skills: SkillDictionary | null;
  profile: GoalProfile | null;
  names: OwnerLabelSource | null;
  attribution: string | null;
  diag?: string | null;
  deck?: readonly DeckSlotView[] | null;
  gimmicks?: readonly GimmickCard[] | null;
  myEvents?: MyEventIndex | null;
}

export function overlaySnapshot(i: SnapshotInput): OverlaySnapshot {
  const s = i.state;
  const t = s ? latestTurn(s) : null;
  let event: OverlaySnapshot['event'] = null;
  if (s && i.eventOnScreen && s.current?.eventId && i.events) {
    const ev = i.events.byId(s.current.eventId);
    if (ev)
      event = {
        title: ev.event.nameKo,
        choices: ev.event.choices.map((c) => {
          const sum = summarizeChoice(c);
          return {
            label: c.label ?? m.helper.choice(c.index),
            effects: describeChoice(sum),
            important: sum.hints.some((h) => isImportant(gradeOf(i.profile, h.skillId))),
          };
        }),
      };
  }
  // 내 기록으로 맞춘 이벤트(TRN-10): 저장한 선택지와 결과 문구
  const my = s?.current?.myEventId && i.myEvents ? i.myEvents.byId(s.current.myEventId) : undefined;
  if (s && i.eventOnScreen && !event && my)
    event = {
      title: my.title,
      mine: true,
      choices: my.choices.map((c, k) => ({
        label: c.label || m.helper.choice(k),
        effects: c.result ? [c.result] : [],
        important: false,
      })),
    };
  // 데이터에도 내 기록에도 없는 이벤트: 제목만(저장은 앱 창에서, 버블은 단추를 연결한 뒤)
  const unknownEvent =
    s && i.eventOnScreen && !event && s.current && !s.current.eventId && s.current.title
      ? { title: s.current.title }
      : null;
  const hints = s
    ? hintRows(s, i.skills)
        .map((h) => ({
          name: h.name,
          lv: h.hintLv,
          important: isImportant(gradeOf(i.profile, h.skillId)),
          uncertain: h.uncertain,
          order: s.hints[h.skillId]?.sources.length ?? 0,
        }))
        .sort((a, b) => Number(b.important) - Number(a.important) || b.lv - a.lv)
        .slice(0, 6)
        .map(({ order: _order, ...h }) => h)
    : [];
  const remaining =
    s && i.events
      ? remainingEvents(s, i.events)
          .filter((o) => o.owner.kind === 'support')
          .map((o) => ({
            label: ownerLabel(o.owner, i.names),
            remaining: o.remaining,
            total: o.total,
            important: o.remainingHintSkills.filter((id) => isImportant(gradeOf(i.profile, id)))
              .length,
          }))
      : [];
  return {
    v: 1,
    live: i.live,
    turn: t
      ? {
          label: turnLabel(t.turn),
          stats: t.stats,
          skillPt: t.skillPt,
          mood: t.mood ? (m.mood[t.mood] ?? null) : null,
          energy: t.energy,
          turnsLeft: t.turnsLeft,
        }
      : null,
    event,
    hints,
    remaining,
    attribution: i.attribution,
    ...(i.diag ? { diag: i.diag } : {}),
    ...(i.deck ? { deck: overlayDeck(i.deck, i.names) } : {}),
    ...(i.gimmicks?.length ? { gimmicks: [...i.gimmicks] } : {}),
    ...(unknownEvent ? { unknownEvent } : {}),
  };
}

/** 덱 칸 → 오버레이 값(빈 칸 제외, 이름은 짧은 이름) */
export function overlayDeck(
  slots: readonly DeckSlotView[],
  names: OwnerLabelSource | null,
): OverlayDeckSlot[] {
  return slots
    .filter((x) => x.id)
    .map((x) => ({
      kind: x.ref.kind,
      label:
        (x.ref.kind === 'support' ? names?.support(x.id!) : names?.card(x.id!)) ?? m.unknownCard,
      skills:
        x.rows?.map((r) => ({
          name: r.name,
          lv: r.hintLv,
          acquired: r.acquired,
          important: r.important,
        })) ?? null,
    }));
}

/** 오버레이가 받은 값 검사(다른 버전·깨진 값은 버린다) */
export function isOverlaySnapshot(v: unknown): v is OverlaySnapshot {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<OverlaySnapshot>;
  return (
    o.v === 1 && Array.isArray(o.hints) && Array.isArray(o.remaining) && typeof o.live === 'string'
  );
}

/** 기록 목록용 요약 */
export function summarize(state: TrainingState): SessionSummary {
  const t = latestTurn(state);
  return {
    trainee: state.deck.trainee,
    supports: [...state.deck.supports],
    lastTurn: t?.turn ?? null,
    stats: t ? [...t.stats] : [],
    hints: Object.keys(state.hints).length,
    ended: state.ended,
  };
}

/** 같은 덱(육성마 + 서포트 6장 집합)인지 */
export function sameDeck(a: SessionSummary, b: SessionSummary): boolean {
  if (!a.trainee || a.trainee !== b.trainee) return false;
  const key = (s: SessionSummary) => [...s.supports].filter(Boolean).sort().join(',');
  return key(a) === key(b) && key(a) !== '';
}

export const statTotal = (stats: readonly (number | null)[]): number | null =>
  stats.length === 5 && stats.every((v) => v != null)
    ? (stats as number[]).reduce((a, b) => a + b, 0)
    : null;

/**
 * 진단 한 줄(개발 중 기능을 켰을 때만): 인식 기록을 대조한 결과를 숫자·id로만. OCR 원문·그림은 남기지 않는다.
 * 예: "UmaCapture match event id=s30001-af8941e6 conf=0.92 cands=1"
 */
export function matchDiag(
  body: TrainingEntryBody,
  ctx: { events: EventIndex | null; skills: SkillDictionary | null },
): string | null {
  const conf = (n: number | undefined) => (n == null ? 'n' : n.toFixed(2));
  switch (body.kind) {
    case 'hud':
      return `UmaCapture match hud turn=${parseTrainingDate(body.dateText, null, body.turnsLeft)?.turn ?? 'n'}`;
    case 'event': {
      const c = ctx.events ? matchEventTitle(ctx.events, body.title) : [];
      return `UmaCapture match event id=${c[0]?.id ?? 'n'} conf=${conf(c[0]?.score)} cands=${c.length}`;
    }
    case 'hint': {
      const h = parseHintText(body.text);
      const s = h && ctx.skills ? ctx.skills.match(h.name) : null;
      return `UmaCapture match hint ids=${s?.skill.id ?? 'n'} lv=+${h?.delta ?? 'n'} conf=${conf(s?.score)}`;
    }
    case 'skill-seen': {
      const s = body.name && ctx.skills ? ctx.skills.match(body.name) : null;
      return `UmaCapture match skill ids=${s?.skill.id ?? 'n'} lv=${body.hintLv ?? 'n'} sp=${body.cost ?? 'n'} conf=${conf(s?.score)}`;
    }
    default:
      return null;
  }
}

// ── 덱 카드·인자별 스킬(TRN-09) ─────────────────────────────────────────────

export interface DeckSkillView extends DeckSkillRow {
  name: string;
  grade: SkillGrade | null;
  important: boolean;
}

export interface DeckSlotView {
  ref: DeckSlotRef;
  /** 카드 id(빈 칸 null) */
  id: string | null;
  /** 스킬 목록. 부모가 연결되지 않았으면 null("인자 정보 없음") */
  rows: DeckSkillView[] | null;
  /** 부모 칸에 연결한 인자 개체 id */
  linked: string | null;
}

export interface DeckSlotInput {
  state: TrainingState;
  card: (id: string) => CardSkills | undefined;
  support: (id: string) => SupportSkills | undefined;
  /** 연결한 인자 개체의 인자 목록(없으면 undefined) */
  individual: (id: string) => readonly FactorLike[] | undefined;
  skills: SkillDictionary | null;
  profile: GoalProfile | null;
}

/**
 * 덱 줄의 칸 9개(육성마 1·서포트 6·부모 2)와 칸마다의 스킬(이름·힌트 Lv·획득·목표 등급).
 * 필요한 등급 스킬(필수·핵심)을 먼저, 그다음 원래 순서
 */
export function deckSlotViews(i: DeckSlotInput): DeckSlotView[] {
  const s = i.state;
  const view = (rows: DeckSkillRow[]): DeckSkillView[] =>
    rows
      .map((r) => {
        const grade = gradeOf(i.profile, r.skillId);
        return {
          ...r,
          name: i.skills?.byId(r.skillId)?.name ?? r.skillId,
          grade,
          important: isImportant(grade),
        };
      })
      .sort((a, b) => Number(b.important) - Number(a.important));
  const out: DeckSlotView[] = [];
  const t = s.deck.trainee;
  const card = t ? i.card(t) : undefined;
  out.push({
    ref: { kind: 'trainee' },
    id: t,
    rows: card ? view(traineeSkillRows(s, card)) : [],
    linked: null,
  });
  s.deck.supports.forEach((id, index) => {
    const sup = id ? i.support(id) : undefined;
    out.push({
      ref: { kind: 'support', index },
      id: id ?? null,
      rows: sup ? view(supportSkillRows(s, sup)) : [],
      linked: null,
    });
  });
  ([0, 1] as const).forEach((index) => {
    // 연결한 개체가 지워졌으면 연결 없음으로 본다(다시 고를 수 있게)
    const factors = s.parentLinks[index] ? i.individual(s.parentLinks[index]!) : undefined;
    const linked = factors ? s.parentLinks[index]! : null;
    out.push({
      ref: { kind: 'parent', index },
      id: s.deck.parents[index] ?? null,
      rows:
        factors && i.skills
          ? view(parentSkillRows(s, parentSkillFactors(factors, i.skills)))
          : null,
      linked,
    });
  });
  return out;
}

// ── 기믹 시점 공략(TRN-08) ──────────────────────────────────────────────────

export interface GimmickCard {
  key: string;
  name: string;
  /** '클래식 7월 전반 ~ 8월 후반'(턴 기믹) */
  timing: string | null;
  /** 추천 선택(앞이 우선). 사용자가 숨긴 것은 이미 빠졌다 */
  choices: string[];
  reason: string;
  memo: string | null;
  /** 원문 링크(사용자 기믹은 없음) */
  source: string | null;
}

/**
 * 화면 종류(캡처 판별) → 기믹 화면 슬러그(`timing.screen`). 화면 기준 기믹은 이 화면이 떠 있을 때만 나온다.
 * 무인도 건설 계획 등은 실기기 fixture로 화면 판별을 넣은 뒤 여기에 한 줄씩 더한다(TRN-08 화면 기준)
 */
export const GIMMICK_SCREENS: Readonly<Record<string, string>> = {};

export const gimmickScreenOf = (kind: string | null): string | null =>
  (kind && GIMMICK_SCREENS[kind]) ?? null;

/**
 * 지금 기믹 시점인 공략 카드. 턴 기믹은 턴이 범위 안일 때, 화면 기믹은 그 화면이 떠 있을 때(screen).
 * 시나리오를 모르면 아무것도 없다. 보이는 추천 선택이 하나도 없는 기믹(사용자가 모두 숨김)은 뺀다
 */
export function gimmickCards(
  gimmicks: readonly MergedGimmick[] | null,
  at: { scenarioId: string | null; turn: number | null; screen?: string | null },
): GimmickCard[] {
  if (!gimmicks || !at.scenarioId) return [];
  const turn = at.turn != null && at.turn > 0 ? at.turn : null;
  const screen = at.screen ?? null;
  if (turn == null && screen == null) return [];
  return activeGimmicks(gimmicks, { scenarioId: at.scenarioId, turn, screen })
    .filter((g) => g.choices.length > 0)
    .map((g) => ({
      key: g.key,
      name: g.name,
      timing: timingLabel(g.timing),
      choices: [...g.choices],
      reason: g.reason,
      memo: g.memo,
      source: g.source,
    }));
}

/** 기록 목록 날짜: 저장 시각(ISO, UTC)을 KST 달력 날짜로(리뷰 16: UTC 앞 10글자라 자정~오전 9시 기록이 전날로 보였다) */
export function recordDate(createdAt: string): string {
  const t = Date.parse(createdAt);
  return Number.isFinite(t) ? kstDate(t) : createdAt.slice(0, 10);
}

/** 숫자 표시: 천 단위 쉼표(1,320), 없으면 —(UI 점검 #26) */
export const fmtNum = (v: number | null | undefined): string =>
  v == null ? '—' : v.toLocaleString('ko-KR');
