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
} from '@uma/domain/training';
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
    choices: { label: string; effects: string[]; important: boolean }[];
  } | null;
  /** 최근에 오른 힌트(최대 6) */
  hints: { name: string; lv: number; important: boolean; uncertain: boolean }[];
  /** 서포트 카드별 남은 이벤트 */
  remaining: { label: string; remaining: number; total: number; important: number }[];
  attribution: string | null;
  /** 개발용 진단 한 줄(설정 '개발 중 기능'일 때만, 숫자·이름만). 없으면 생략 */
  diag?: string | null;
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
  };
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
