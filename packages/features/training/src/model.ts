/**
 * 화면용 순수 계산: 선택지 요약 문장, 이름·숫자 표시, 목표 등급, 기록 요약, 기믹 카드, 진단 줄.
 * DOM·저장소 없음(단위 테스트 대상). 덱 칸은 `deck-view.ts`, 오버레이 내용은 `overlay-model.ts`
 */
import {
  EVENT_OVER_MS,
  latestTurn,
  matchEventTitle,
  matchHintSkill,
  parseHintText,
  hudTurn,
  placeSkillLine,
  type ChoiceSummary,
  type RewardSummary,
  type EventIndex,
  type DeckSlotRef,
  type EventOwner,
  type OwnerEvents,
  type Range,
  type SkillDictionary,
  type TrainingEntryBody,
  type TrainingState,
} from '@uma/domain/training';
import type { BudgetSkills } from '@uma/domain/budget';
import { kstDate } from '@uma/core';
import {
  activeGimmicks,
  deadlineLabel,
  deckChoices,
  isBuildPlan,
  timingLabel,
  type MergedGimmick,
} from '@uma/domain/guides';
import type { DirectorBond } from '@uma/domain/training-advice';
import type { SupportType } from '@uma/schema/data';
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
const rangeText = (r: Range): string =>
  r.min === r.max ? signed(r.min) : `${signed(r.min)}~${signed(r.max)}`;

/** 조건 원문을 짧게: "정열 존 상태일 때" → "정열 존일 때" */
const shortWhen = (when: string): string =>
  when
    .replace(/「([①-⑨]).*?」\s*이벤트에서 (\d+)번째 선택지 선택 후/, '$1에서 $2번째 선택지')
    .replace(' 상태일 때', '일 때')
    .replace(' 상태가 아닐 때', '이 아닐 때');

/**
 * 선택지 결과 → 짧은 문장 목록("스피드 +10", "체력 -20~-5", "힌트 외장 탱크 Lv1").
 * 조건이 맞아야 더해 받는 것은 뒤에 조건을 붙여 적는다("스킬 Pt +5~+6 (정열 존일 때)")
 */
export const describeChoice = (s: ChoiceSummary): string[] => [
  ...(s.unknown ? [m.helper.unknownResult] : []),
  ...(splits(s) ? describeBranches(s.branches) : describeRewards(s)),
  ...s.extras.flatMap((x) => {
    const got = describeRewards(x);
    return got.length ? [`${got.join(' · ')} (${shortWhen(x.when)})`] : [];
  }),
];

/** 받는 것의 종류(값은 보지 않음) */
const kindsOf = (s: RewardSummary): string =>
  JSON.stringify([
    Object.keys(s.stats).sort(),
    [s.energy, s.maxEnergy, s.mood, s.skillPt, s.bond].map(Boolean),
    s.hints.map((h) => h.name).sort(),
    s.statuses.map((x) => `${x.gain}${x.name}`).sort(),
    s.scenario.map((x) => x.name).sort(),
    s.chainEnd,
  ]);

/**
 * 갈래를 나눠 적어야 하는지(D339): 갈래에 이름이 있거나 받는 것의 종류가 다르다. 합치면 한 번에 다 받는 것처럼 보인다.
 * 값만 다르면 범위로 적는다("체력 -20~-5")
 */
const splits = ({ branches }: ChoiceSummary): boolean =>
  branches.some((b) => b.when !== null && b.when !== '또는') ||
  new Set(branches.map(kindsOf)).size > 1;

/** 모든 갈래에서 똑같이 받는 것을 먼저, 나머지는 갈래마다 한 줄 */
function describeBranches(branches: ChoiceSummary['branches']): string[] {
  const lines = branches.map(describeRewards);
  const shared = lines[0]!.filter((x) => lines.every((l) => l.includes(x)));
  return [
    ...shared,
    ...branches.map((b, i) => {
      const own = lines[i]!.filter((x) => !shared.includes(x));
      const name = b.when && b.when !== '또는' ? shortWhen(b.when) : m.helper.branch(i + 1);
      return `${name}: ${own.join(' · ') || m.helper.nothingMore}`;
    }),
  ];
}

function describeRewards(s: RewardSummary): string[] {
  const out: string[] = [];
  const add = (x: { random?: true }, text: string) =>
    out.push(x.random ? m.helper.sometimes(text) : text);
  for (const [k, r] of Object.entries(s.stats))
    if (r) add(r, `${STAT_LABEL[k] ?? k} ${rangeText(r)}`);
  if (s.energy) add(s.energy, `체력 ${rangeText(s.energy)}`);
  if (s.maxEnergy) add(s.maxEnergy, `최대 체력 ${rangeText(s.maxEnergy)}`);
  if (s.mood) add(s.mood, `의욕 ${rangeText(s.mood)}`);
  if (s.skillPt) add(s.skillPt, `스킬 Pt ${rangeText(s.skillPt)}`);
  for (const x of s.scenario) out.push(x.range ? `${x.name} ${rangeText(x.range)}` : x.name);
  if (s.bond) add(s.bond, `우정도 ${rangeText(s.bond)}`);
  for (const h of s.hints) add(h, `힌트 ${h.name}${h.hintLv ? ` Lv${h.hintLv}` : ''}`);
  for (const st of s.statuses) add(st, `${st.gain ? '' : '해소: '}${st.name}`);
  if (s.chainEnd) out.push(m.helper.chainEnd);
  return out;
}

/** 이벤트 이름 + 연속 이벤트 단계. 이름에 이미 번호(①②③)가 있으면 단계를 붙이지 않는다(D52) */
export const eventName = (e: { nameKo: string; step: number | null }): string =>
  e.step && !/[①-⑳]/.test(e.nameKo) ? `${e.nameKo} (${e.step})` : e.nameKo;

/** 목표 프로필의 스킬 등급(없으면 null) */
export function gradeOf(profile: GoalProfile | null, skillId: string | null): SkillGrade | null {
  if (!profile || !skillId) return null;
  const i = profile.index[skillId];
  return i == null ? null : (profile.skills[i]?.grade ?? null);
}

export const isImportant = (g: SkillGrade | null): boolean => g === 'required' || g === 'core';

/** 남은 이벤트가 주는 힌트 가운데 목표 스킬(필수·핵심) 수 */
export const importantLeft = (profile: GoalProfile | null, o: OwnerEvents): number =>
  o.remainingHintSkills.filter((id) => isImportant(gradeOf(profile, id))).length;

/** 덱 칸 이름(육성마·부모 1번·서포트 1번) */
export const slotLabel = (ref: DeckSlotRef): string =>
  ref.kind === 'trainee'
    ? m.deck.trainee
    : ref.kind === 'parent'
      ? m.deck.parentSlot(ref.index)
      : m.deck.supportSlot(ref.index);

/** 시기 표시: 턴 번호 → "클래식 4월 후반" */
export function turnLabel(turn: number | null | undefined): string | null {
  if (turn == null || turn <= 0) return null;
  if (turn > 72) return `${m.years[3]} ${turn - 72}`;
  const y = Math.floor((turn - 1) / 24);
  const mo = Math.floor(((turn - 1) % 24) / 2) + 1;
  return `${m.years[y]} ${mo}월 ${(turn - 1) % 2 ? '후반' : '전반'}`;
}

/** 줄의 턴 이름. 턴을 모르면 화면의 시기 글자라도(예: '주니어급 데뷔 이전', D106). 짐작한 턴은 괄호로 구별한다(D373) */
export function snapshotLabel(t: {
  turn: number;
  dateText: string | null;
  guessed?: true;
}): string {
  const label = turnLabel(t.turn) ?? t.dateText ?? '—';
  return t.guessed ? `(${label})` : label;
}

export interface OwnerLabelSource {
  support(id: string): string | undefined;
  card(id: string): string | undefined;
}

export function ownerLabel(owner: EventOwner, names: OwnerLabelSource | null): string {
  if (owner.kind === 'common') return m.events.common;
  if (owner.kind === 'scenario') return m.events.scenario;
  if (owner.kind === 'shared') return m.events.shared;
  if (owner.kind === 'chara') return names?.card(owner.id) ?? m.events.chara;
  return names?.support(owner.id) ?? m.unknownCard;
}

/** 마지막 이벤트가 이미 지나갔는지(세션은 다음 이벤트가 뜰 때까지 마지막 이벤트를 들고 있다) */
export function isPastEvent(s: TrainingState): boolean {
  const t = latestTurn(s);
  return !!s.current && (s.ended || (!!t && t.at >= s.current.at + EVENT_OVER_MS));
}

/** 아직 읽거나 적은 것이 하나도 없는 세션인지(덱만 정함) */
export const isBlank = (s: TrainingState): boolean =>
  !s.turns.length &&
  !s.current &&
  !s.factors.length &&
  !Object.keys(s.hints).length &&
  !Object.keys(s.seen).length;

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
 * 진단 한 줄(설정 '인식 진단'을 켰을 때만): 인식 기록을 대조한 결과를 숫자·id로만. OCR 원문·그림은 남기지 않는다.
 * 예: "UmaCapture match event id=s30001-af8941e6 conf=0.92 cands=1"
 */
export function matchDiag(
  body: TrainingEntryBody,
  ctx: { events: EventIndex | null; skills: SkillDictionary | null; tiers?: BudgetSkills | null },
): string | null {
  const conf = (n: number | undefined) => (n == null ? 'n' : n.toFixed(2));
  switch (body.kind) {
    case 'hud':
      return `UmaCapture match hud turn=${hudTurn(body) ?? 'n'}`;
    case 'event': {
      const c = ctx.events ? matchEventTitle(ctx.events, body.title) : [];
      return `UmaCapture match event id=${c[0]?.id ?? 'n'} conf=${conf(c[0]?.score)} cands=${c.length}`;
    }
    case 'hint': {
      const h = parseHintText(body.text);
      const s = h && ctx.skills ? matchHintSkill(ctx.skills, h.name) : null;
      return `UmaCapture match hint ids=${s?.skill.id ?? 'n'} lv=+${h?.delta ?? 'n'} conf=${conf(s?.score)}`;
    }
    case 'skill-seen': {
      const s =
        body.name && ctx.skills
          ? placeSkillLine({ ...body, name: body.name }, ctx.skills, ctx.tiers)
          : null;
      return `UmaCapture match skill ids=${s?.skill.id ?? 'n'} lv=${s?.hintLv ?? body.hintLv ?? 'n'} sp=${body.cost ?? 'n'} conf=${conf(s?.score)}`;
    }
    default:
      return null;
  }
}

// ── 기믹 시점 공략(TRN-08) ──────────────────────────────────────────────────

export interface GimmickCard {
  key: string;
  name: string;
  /** '클래식 7월 전반 ~ 8월 후반'(턴 기믹). 마감 기믹은 '시니어 2월 전반까지' */
  timing: string | null;
  /** 마감이 있는 조건: 미리 알리는 것이라 한 줄로 보인다 */
  deadline?: boolean;
  /** 추천 선택(앞이 우선). 사용자가 숨긴 것은 이미 빠졌다 */
  choices: string[];
  /** 지금 덱에만 맞는 편성이면 어느 덱인지('스피드 2·파워 2 덱') */
  deck?: string;
  /** 이 기믹의 이사장 우정을 채웠는지 아는 만큼. 모르면 없음 */
  director?: DirectorBond;
  reason: string;
  memo: string | null;
  /** 원문 링크(사용자 기믹은 없음) */
  source: string | null;
}

/**
 * 화면 종류(캡처 판별) → 기믹 화면 슬러그(`timing.screen`). 화면 기준 기믹은 이 화면이 떠 있을 때만 나온다.
 * 무인도 건설 계획 등은 실기기 fixture로 화면 판별을 넣은 뒤 여기에 한 줄씩 더한다(TRN-08 화면 기준)
 */
const GIMMICK_SCREENS: Readonly<Record<string, string>> = {};

export const gimmickScreenOf = (kind: string | null): string | null =>
  (kind && GIMMICK_SCREENS[kind]) ?? null;

/** 이사장 우정도 있어야 하는 기믹(시니어 4월 전반의 고유 스킬 레벨업). 시나리오마다 같은 id다 */
const DIRECTOR_GIMMICK = 'unique-lv-apr';

/** 지금 보일 기믹의 조건 */
export interface GimmickWhen {
  scenarioId: string | null;
  turn: number | null;
  screen?: string | null;
  planChosen?: boolean;
}

/**
 * 지금 보일 기믹. 카드와 행동 추천이 같이 쓴다: 카드를 숨긴 기믹의 행동은 권하지 않는다.
 * 보이는 추천 선택이 하나도 없는 기믹(사용자가 모두 숨김)과 이미 고른(planChosen) 무인도 건설 계획을 뺀다
 */
export function shownGimmicks(
  gimmicks: readonly MergedGimmick[],
  { scenarioId, turn, screen = null, planChosen }: GimmickWhen,
): MergedGimmick[] {
  const at = { scenarioId, turn: turn != null && turn > 0 ? turn : null, screen };
  return activeGimmicks(gimmicks, at).filter(
    (g) => g.choices.length > 0 && !(planChosen && isBuildPlan(g)),
  );
}

/**
 * 지금 기믹 시점인 공략 카드. 턴 기믹은 턴이 범위 안일 때, 화면 기믹은 그 화면이 떠 있을 때(screen).
 * 시나리오를 모르면 아무것도 없다. 무인도 건설 계획은 덱을 알면(deckTypes) 그 덱의 편성만 남긴다. 사용자가 고친 것은 줄이지 않는다
 */
export function gimmickCards(
  gimmicks: readonly MergedGimmick[] | null,
  at: GimmickWhen & {
    deckTypes?: readonly SupportType[] | null;
    director?: DirectorBond | null;
  },
): GimmickCard[] {
  if (!gimmicks || !at.scenarioId) return [];
  return shownGimmicks(gimmicks, at).map((g) => {
    const fits = isBuildPlan(g) && g.origin === 'default';
    const { choices, deck } = deckChoices(g.choices, (fits && at.deckTypes) || null);
    return {
      key: g.key,
      name: g.name,
      timing: g.deadline ? deadlineLabel(g.timing) : timingLabel(g.timing),
      ...(g.deadline ? { deadline: true } : {}),
      choices,
      ...(deck ? { deck } : {}),
      ...(at.director && g.id === DIRECTOR_GIMMICK ? { director: at.director } : {}),
      reason: g.reason,
      memo: g.memo,
      source: g.source,
    };
  });
}

/** 기록 목록 날짜: 저장 시각(ISO, UTC)을 KST 달력 날짜로(리뷰 16: UTC 앞 10글자라 자정~오전 9시 기록이 전날로 보였다) */
export function recordDate(createdAt: string): string {
  const t = Date.parse(createdAt);
  return Number.isFinite(t) ? kstDate(t) : createdAt.slice(0, 10);
}

/** 줄이 바뀌어도 갈라지지 않는 날짜(D478): 붙임표마다 뒤에 단어 결합자를 넣는다 */
export const solidDate = (date: string): string => date.replaceAll('-', '-\u2060');

/** 숫자 표시: 천 단위 쉼표(1,320), 없으면 —(UI 점검 #26) */
export const fmtNum = (v: number | null | undefined): string =>
  v == null ? '—' : v.toLocaleString('ko-KR');
