/**
 * 시나리오 기믹 공략(GDE-04) 순수 판정. 공략 화면("시나리오" 탭)과 육성 도우미(TRN-08, T15)가 같이 쓴다.
 * - gimmicksFor: 시나리오 id → 기믹 목록(시점 순)
 * - activeGimmicks: (시나리오, 지금 턴·화면) → 지금 해당하는 기믹. 시나리오를 모르면 빈 목록(아무것도 띄우지 않는다)
 */
import type { GimmickAction, GimmickTiming, ScenarioGimmick, ServerDates } from '@uma/schema/data';

/**
 * 지금 육성 위치. turn = 육성 턴 번호(1~72, 파이널즈 73~, `parseTrainingDate`의 turn — HUD의 '남은 턴'은
 * 다음 목표까지라 쓰지 않는다), screen = 인식한 화면 종류(`@uma/schema/capture` SCREEN_KINDS 등)
 */
export interface GimmickMoment {
  scenarioId: string | null;
  turn?: number | null;
  screen?: string | null;
}

/** 시점 정렬 키: 턴 기믹은 시작 턴 순, 화면 기믹은 턴 기믹 뒤(이름순) */
function timingOrder(t: GimmickTiming): number {
  return t.kind === 'turns' ? t.from * 100 + t.to : 100_000;
}

/** 시점 판정에 필요한 최소 모양(기본 기믹·합친 기믹 둘 다) */
export type TimedGimmick = Pick<ScenarioGimmick, 'scenarioId' | 'name' | 'timing'>;

/** 시나리오의 기믹을 시점 순으로 */
export function gimmicksFor<T extends TimedGimmick>(
  items: readonly T[],
  scenarioId: string | null,
): T[] {
  if (!scenarioId) return [];
  return items
    .filter((g) => g.scenarioId === scenarioId)
    .sort(
      (a, b) =>
        timingOrder(a.timing) - timingOrder(b.timing) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}

/** 지금 해당하는 기믹(턴 범위 안이거나 같은 화면). 시나리오를 모르면 빈 목록 */
export function activeGimmicks<T extends TimedGimmick>(
  items: readonly T[],
  at: GimmickMoment,
): T[] {
  return gimmicksFor(items, at.scenarioId).filter((g) =>
    g.timing.kind === 'turns'
      ? at.turn != null && at.turn >= g.timing.from && at.turn <= g.timing.to
      : at.screen != null && at.screen === g.timing.screen,
  );
}

const YEARS = ['주니어', '클래식', '시니어'] as const;

/** 턴 번호 → '클래식 7월 전반'(73~ = '파이널즈') */
export function turnLabel(turn: number): string {
  if (turn > 72) return '파이널즈';
  const i = turn - 1;
  const year = YEARS[Math.floor(i / 24)] ?? '';
  const month = Math.floor((i % 24) / 2) + 1;
  return `${year} ${month}월 ${i % 2 === 0 ? '전반' : '후반'}`;
}

/** 시점 표시: 턴 범위는 '클래식 7월 전반 ~ 8월 후반', 화면은 null(화면 이름은 기능이 붙인다) */
export function timingLabel(t: GimmickTiming): string | null {
  if (t.kind !== 'turns') return null;
  const from = turnLabel(t.from);
  if (t.from === t.to) return from;
  const to = turnLabel(t.to);
  const [fy] = from.split(' ');
  const [ty] = to.split(' ');
  return `${from} ~ ${fy === ty ? to.slice(ty!.length + 1) : to}`;
}

/** 마감 표시: '시니어 2월 전반까지' */
export function deadlineLabel(t: GimmickTiming): string | null {
  return t.kind === 'turns' ? `${turnLabel(t.to)}까지` : null;
}

/** 확인 날짜가 오래됐는지("확인 필요"): 오늘보다 staleDays일 넘게 지났거나, 그 뒤 한국 서버 패치가 있었으면 */
export const GIMMICK_STALE_DAYS = 120;
export function isGimmickStale(
  checkedAt: string,
  today: string,
  opts: { staleDays?: number; lastPatch?: string | null } = {},
): boolean {
  if (opts.lastPatch && checkedAt < opts.lastPatch) return true;
  const day = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
  return day(today) - day(checkedAt) > (opts.staleDays ?? GIMMICK_STALE_DAYS);
}

/**
 * 한국 서버에 나오기 전에 확인한 내용인지. 그때는 일본 서버 자료밖에 없어 화면에 "일본 서버 기준"을 적는다.
 * 출시 뒤 다시 확인해 checkedAt을 고치면 사라진다. 출시일을 모르면 나오지 않은 것으로 본다
 */
export function isCheckedBeforeKrRelease(
  checkedAt: string,
  dates: Pick<ServerDates, 'krDate' | 'krEstimated'>,
): boolean {
  const release = dates.krDate ?? dates.krEstimated;
  return !release || checkedAt < release;
}

// ─── 사용자 편집(GDE-04, 2026-12-12 사용자 결정) ─────────────────────
// 공략의 방향(추천 선택의 순서·교체·추가·숨김, 이유 한 줄, 내 메모)을 사용자가 고친다.
// 고친 값은 기능(guides)의 저장소에 두고, 여기서는 기본 데이터와 합치는 규칙만 둔다.

/** 추천 선택 하나(편집본). hidden이면 화면·육성 도우미에 보이지 않는다 */
export interface GimmickChoiceEdit {
  text: string;
  hidden: boolean;
}

/** 기본 기믹 하나에 대한 사용자 편집. base = 고칠 때의 기본값(이후 데이터가 바뀌었는지 비교용) */
export interface GimmickEdit {
  choices: GimmickChoiceEdit[];
  /** null = 기본 이유 그대로 */
  reason: string | null;
  memo: string;
  /** 그 턴에 할 행동. 없으면(예전 기록 포함) 고르지 않은 것이라 기본값을 따르고, 빈 목록이면 행동 없음 */
  actions?: GimmickAction[];
  base: { choices: string[]; reason: string };
}

/** 사용자가 직접 추가한 기믹(견본 데이터가 없어도 쓴다). 턴 기믹만 */
export interface UserGimmick {
  id: string;
  scenarioId: string;
  name: string;
  timing: { kind: 'turns'; from: number; to: number };
  choices: GimmickChoiceEdit[];
  reason: string;
  memo: string;
  /** 그 턴에 할 행동. 없으면 정하지 않음 */
  actions?: GimmickAction[];
}

export interface GimmickEdits {
  /** gimmickKey(기본 기믹) → 편집 */
  edits: Record<string, GimmickEdit>;
  added: UserGimmick[];
}

export const EMPTY_GIMMICK_EDITS: GimmickEdits = { edits: {}, added: [] };

/** 편집에서 보이는 추천 선택 상한(기본 데이터는 1~4개, 사용자는 더 적어 둘 수 있다) */
export const MAX_EDIT_CHOICES = 6;

/**
 * 합친 기믹(공략 화면·육성 도우미가 쓰는 값). choices는 보이는 것만 순서대로.
 * origin: default(기본 그대로)·edited(기본을 고침)·user(사용자가 추가)
 */
export interface MergedGimmick {
  key: string;
  id: string;
  scenarioId: string;
  name: string;
  timing: GimmickTiming;
  choices: string[];
  /** 숨긴 추천 선택(편집 화면용) */
  hiddenChoices: string[];
  /**
   * 그 턴에 할 행동(앞이 추천, 뒤가 대안). 비었거나 없으면 이 기믹은 행동을 말하지 않는다.
   * 화면에 보이는 추천 선택(choices)과 따로 정한 값이라 순서나 개수가 같지 않을 수 있다
   */
  actions?: readonly GimmickAction[];
  /** 마감이 있는 조건. timing.to까지 한 줄로 알린다. 고친 기믹은 고친 내용이 다 보이게 카드로 둔다 */
  deadline?: boolean;
  reason: string;
  memo: string | null;
  /** 사용자 기믹은 null */
  source: string | null;
  checkedAt: string | null;
  origin: 'default' | 'edited' | 'user';
  /** 고친 뒤 기본 데이터(추천 선택·이유)가 바뀌었다 → "기본 공략이 바뀌었어요" */
  defaultChanged: boolean;
}

/** 기본 기믹의 저장 키 */
export const gimmickKey = (g: Pick<ScenarioGimmick, 'scenarioId' | 'id'>): string =>
  `${g.scenarioId}/${g.id}`;

/** 편집 시작값: 기본 추천 선택을 그대로 옮기고 지금 기본값을 base로 남긴다 */
export function editFromDefault(g: ScenarioGimmick): GimmickEdit {
  return {
    choices: g.choices.map((text) => ({ text, hidden: false })),
    reason: null,
    memo: '',
    base: { choices: [...g.choices], reason: g.reason },
  };
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** 고친 뒤 기본 데이터가 바뀌었는지 */
export function defaultChangedSince(g: ScenarioGimmick, edit: GimmickEdit): boolean {
  return !sameList(g.choices, edit.base.choices) || g.reason !== edit.base.reason;
}

/** 편집본 추천 선택 → 보이는 것·숨긴 것(빈 글자는 뺀다) */
function splitChoices(list: readonly GimmickChoiceEdit[]) {
  const clean = list.map((c) => ({ ...c, text: c.text.trim() })).filter((c) => c.text);
  return {
    choices: clean.filter((c) => !c.hidden).map((c) => c.text),
    hiddenChoices: clean.filter((c) => c.hidden).map((c) => c.text),
  };
}

/**
 * 고친 기믹의 행동. 사용자가 고르지 않았으면 기본값을 따르되, 추천 선택을 고쳤으면 비운다:
 * 기본 행동이 사용자가 바꾼 방향과 어긋날 수 있다
 */
function editedActions(g: ScenarioGimmick, e: GimmickEdit, visible: readonly string[]) {
  if (e.actions) return e.actions;
  return sameList(visible, g.choices) ? (g.actions ?? []) : [];
}

/**
 * 기본 기믹 + 사용자 편집 → 합친 기믹. 데이터가 갱신돼도 고친 기믹은 덮어쓰지 않고(defaultChanged만 표시)
 * 사용자 기믹은 그대로 더한다. 순서는 입력 순서(시점 정렬은 gimmicksFor).
 */
export function mergeGimmicks(
  defaults: readonly ScenarioGimmick[],
  edits: GimmickEdits,
): MergedGimmick[] {
  const out: MergedGimmick[] = defaults.map((g) => {
    const key = gimmickKey(g);
    const e = edits.edits[key];
    if (!e)
      return {
        key,
        id: g.id,
        scenarioId: g.scenarioId,
        name: g.name,
        timing: g.timing,
        choices: [...g.choices],
        hiddenChoices: [],
        actions: g.actions ?? [],
        ...(g.deadline ? { deadline: true } : {}),
        reason: g.reason,
        memo: null,
        source: g.source,
        checkedAt: g.checkedAt,
        origin: 'default',
        defaultChanged: false,
      };
    const shown = splitChoices(e.choices);
    return {
      key,
      id: g.id,
      scenarioId: g.scenarioId,
      name: g.name,
      timing: g.timing,
      ...shown,
      actions: editedActions(g, e, shown.choices),
      reason: e.reason?.trim() || g.reason,
      memo: e.memo.trim() || null,
      source: g.source,
      checkedAt: g.checkedAt,
      origin: 'edited',
      defaultChanged: defaultChangedSince(g, e),
    };
  });
  for (const u of edits.added)
    out.push({
      key: `${u.scenarioId}/${u.id}`,
      id: u.id,
      scenarioId: u.scenarioId,
      name: u.name,
      timing: u.timing,
      ...splitChoices(u.choices),
      actions: u.actions ?? [],
      reason: u.reason.trim(),
      memo: u.memo.trim() || null,
      source: null,
      checkedAt: null,
      origin: 'user',
      defaultChanged: false,
    });
  return out;
}
