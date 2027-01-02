/**
 * UMA ASSIST 요약(B18): 사용자가 외부 어시스트에 직접 붙여 넣을 글과 JSON. 순수 함수이고 보내는 일은 없다.
 * 복사하는 것은 `assistSummary`가 골라 담은 것이 전부다: 읽은 숫자, 자료의 id와 표준 이름. 화면 사진, 읽은 글자 원문, 닉네임,
 * 트레이너 ID, 카드, 부모, 직접 적은 기믹 이름은 담지 않는다. 저장 기록은 백업에서 온 망가진 것일 수 있어, 숫자 칸은 유한한 숫자만,
 * 나머지는 정해진 값만 통과시키고 아니면 모름으로 둔다. 새 값을 더하면 `skydive-assist.test.ts`가 고정한 글이 달라져
 * 실패한다
 */
import { SKILL_GRADES, type SkillGrade } from '@uma/schema/goal';
import { joinedAt } from './joined.ts';
import type { SupportType } from './menu-faces.ts';
import { latestRead } from './session.ts';
import type { TrainingState } from './session-types.ts';
import { MOODS, STAT_KEYS, type Mood, type StatName } from './text.ts';

/** 행동 하나. 추천(`TurnChoice`)에서 이유와 견준 값을 뺀 것 */
export type AssistAction =
  | { kind: 'training'; stat: StatName }
  | { kind: 'press'; stats: readonly StatName[] }
  | { kind: 'rest' | 'outing' | 'infirmary' | 'special' }
  /** entry = 출주표에 넣은 레이스. raceId = 그 레이스의 자료 id(자료에 없거나 추천이 고른 레이스면 null). races = 자료의 이름 */
  | { kind: 'race'; entry: boolean; raceId: string | null; races: readonly string[] };

export interface AssistAdvice {
  pick: AssistAction | null;
  alt: AssistAction | null;
}

interface AssistHint {
  id: string;
  name: string;
  grade: SkillGrade | null;
}

/** null은 '모름'이고 빈 목록은 '없음'이다 */
export interface AssistInput {
  state: TrainingState;
  scenario: { id: string; nameKo: string } | null;
  factorRun: boolean;
  /** 덱에 넣은 서포트의 유형. 모르는 카드는 null */
  supportTypes: readonly (SupportType | null)[];
  /** 지금 스킬 Pt가 스킬을 사기 전의 값임 */
  ptSpent: boolean;
  /** 추천을 껐거나 지금 화면을 읽지 못하면 null */
  advice: AssistAdvice | null;
  hints: readonly AssistHint[] | null;
  /** 지금 보이는 기믹. 기본 자료 그대로가 아니면 이름을 담지 않는다 */
  gimmicks: readonly { id: string; name: string; origin: 'default' | 'edited' | 'user' }[] | null;
}

export interface AssistTurn {
  turn: number | null;
  /** 시기를 못 읽어 짐작한 턴 */
  guessed: boolean;
  turnsLeft: number | null;
  /** % */
  energy: number | null;
  mood: Mood | null;
  /** `STAT_KEYS` 순 */
  stats: (number | null)[];
  skillPt: number | null;
}

export interface AssistSummary {
  format: 'uma-assist';
  version: 1;
  scenario: { id: string; name: string } | null;
  purpose: 'main' | 'factor';
  /** 유형 → 장수 */
  deckTypes: Partial<Record<SupportType | 'unknown', number>>;
  /** 육성 중간부터 읽었으면 그 턴. 그 전에 받은 힌트는 모른다 */
  joinedTurn: number | null;
  /** 턴 순. 마지막이 지금이다 */
  turns: AssistTurn[];
  advice: AssistAdvice | null;
  /** 본육성은 필수·핵심만, 인자작은 모두 */
  hints: AssistHint[] | null;
  gimmicks: { id: string; name: string }[] | null;
  /** 이름을 뺀, 직접 고치거나 더한 기믹의 수 */
  editedGimmicks: number;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null =>
  list.find((x) => x === v) ?? null;
/** 자료의 레이스·스킬 id. 트레이너 ID(12자리)보다 짧다 */
const isDataId = (v: unknown): v is string => typeof v === 'string' && /^\d{1,9}$/.test(v);

/** 아는 행동의 아는 칸만 옮긴다. 부르는 쪽의 객체에 붙은 다른 값과 모르는 행동은 따라 나가지 않는다 */
function plainAction(a: AssistAction | null): AssistAction | null {
  if (!a) return null;
  switch (a.kind) {
    case 'training': {
      const stat = oneOf(STAT_KEYS, a.stat);
      return stat && { kind: a.kind, stat };
    }
    case 'press': {
      const stats = a.stats.flatMap((s) => oneOf(STAT_KEYS, s) ?? []);
      return stats.length ? { kind: a.kind, stats } : null;
    }
    case 'race':
      return {
        kind: a.kind,
        entry: a.entry === true,
        raceId: isDataId(a.raceId) ? a.raceId : null,
        races: [...a.races],
      };
    case 'rest':
    case 'outing':
    case 'infirmary':
    case 'special':
      return { kind: a.kind };
    default:
      return null;
  }
}

export function assistSummary(i: AssistInput): AssistSummary {
  const deckTypes: AssistSummary['deckTypes'] = {};
  for (const raw of i.supportTypes) {
    const t = oneOf(DECK_TYPES, raw) ?? 'unknown';
    deckTypes[t] = (deckTypes[t] ?? 0) + 1;
  }
  const turns = i.state.turns.map((snap, k, all): AssistTurn => {
    // 앞 턴에서 이어 온 칸은 이 턴에 읽은 값이 아니다
    const t = latestRead({ ...i.state, turns: [snap] })!;
    const turn = num(t.turn);
    return {
      turn: turn != null && turn > 0 ? turn : null,
      guessed: !!t.guessed,
      turnsLeft: num(t.turnsLeft),
      energy: num(t.energy),
      mood: oneOf(MOODS, t.mood),
      stats: STAT_KEYS.map((_, s) => num(t.stats[s])),
      skillPt: i.ptSpent && k === all.length - 1 ? null : num(t.skillPt),
    };
  });
  const named = i.gimmicks?.filter((g) => g.origin === 'default');
  return {
    format: 'uma-assist',
    version: 1,
    scenario: i.scenario && { id: i.scenario.id, name: i.scenario.nameKo },
    purpose: i.factorRun ? 'factor' : 'main',
    deckTypes,
    joinedTurn: num(joinedAt(i.state)),
    turns,
    advice: i.advice && { pick: plainAction(i.advice.pick), alt: plainAction(i.advice.alt) },
    hints:
      i.hints
        ?.filter((h) => isDataId(h.id))
        .filter((h) => i.factorRun || h.grade === 'required' || h.grade === 'core')
        .map(({ id, name, grade }) => ({ id, name, grade: oneOf(SKILL_GRADES, grade) })) ?? null,
    gimmicks: named?.map(({ id, name }) => ({ id, name })) ?? null,
    editedGimmicks: (i.gimmicks?.length ?? 0) - (named?.length ?? 0),
  };
}

export const assistJson = (s: AssistSummary): string => JSON.stringify(s, null, 2);

const UNKNOWN = '모름';
const NONE = '없음';
const TYPE_NAMES: Record<SupportType | 'unknown', string> = {
  speed: '스피드',
  stamina: '스태미나',
  power: '파워',
  guts: '근성',
  wit: '지능',
  friend: '친구',
  group: '그룹',
  unknown: UNKNOWN,
};
/** 글에 적는 순서 */
const DECK_TYPES = [...STAT_KEYS, 'friend', 'group', 'unknown'] as const;
const MOOD_NAMES: Record<Mood, string> = {
  best: '최상',
  good: '양호',
  normal: '보통',
  bad: '저조',
  worst: '최악',
};
const YEARS = ['주니어', '클래식', '시니어'];
const LAST_YEAR_TURN = 72;
/** 레이스 이름은 이만큼만 적고 나머지는 센다 */
const RACES_SHOWN = 3;

function turnText({ turn, guessed }: AssistTurn): string {
  if (turn == null) return UNKNOWN;
  const k = turn - 1;
  const name =
    turn > LAST_YEAR_TURN
      ? `파이널즈 ${turn - LAST_YEAR_TURN}`
      : `${YEARS[Math.floor(k / 24)]} ${Math.floor((k % 24) / 2) + 1}월 ${k % 2 ? '후반' : '전반'}`;
  return `${name} (${turn}턴${guessed ? ', 짐작' : ''})`;
}

function actionText(a: AssistAction): string {
  switch (a.kind) {
    case 'training':
      return `${TYPE_NAMES[a.stat]} 훈련`;
    case 'press':
      return `${a.stats.map((s) => TYPE_NAMES[s]).join('·')} 훈련 눌러 보기`;
    case 'rest':
      return '휴식';
    case 'outing':
      return '외출';
    case 'infirmary':
      return '양호실';
    case 'special':
      return '섬 특훈';
    case 'race': {
      const more = a.races.length - RACES_SHOWN;
      const names = a.races.slice(0, RACES_SHOWN).join(', ') + (more > 0 ? ` 외 ${more}개` : '');
      return `${a.entry ? '출주표의 레이스' : '레이스'}${names && ` (${names})`}`;
    }
  }
}

const known = <T>(v: T | null | undefined, text: (v: T) => string) =>
  v == null ? UNKNOWN : text(v);
/** 빈 목록은 '없음', null은 '모름' */
const listText = (xs: readonly string[] | null) => known(xs, (v) => v.join(', ') || NONE);

/** 사람과 외부 어시스트가 함께 읽는 글. 지난 턴은 JSON에만 있다 */
export function assistText(s: AssistSummary): string {
  const t = s.turns.at(-1);
  const deck = DECK_TYPES.flatMap((x) =>
    s.deckTypes[x] ? [`${TYPE_NAMES[x]} ${s.deckTypes[x]}`] : [],
  );
  const gimmicks = s.gimmicks && [
    ...s.gimmicks.map((g) => g.name),
    ...(s.editedGimmicks ? [`직접 고친 기믹 ${s.editedGimmicks}개(이름은 뺌)`] : []),
  ];
  const joined = s.joinedTurn == null ? '' : `(${s.joinedTurn}턴부터 읽어 이미 받았을 수 있음)`;
  return [
    'UMA ASSIST 요약 (읽기 전용, 한국 서버)',
    `시나리오: ${known(s.scenario, (x) => x.name)}`,
    `목적: ${s.purpose === 'factor' ? '인자작' : '본육성'}`,
    `덱 유형: ${deck.join(', ') || UNKNOWN}`,
    `시기: ${known(t, turnText)}`,
    `목표 레이스까지: ${known(t?.turnsLeft, (n) => `${n}턴`)}`,
    `체력: ${known(t?.energy, (n) => `${n}%`)}`,
    `의욕: ${known(t?.mood, (x) => MOOD_NAMES[x])}`,
    `스탯: ${STAT_KEYS.map((k, n) => `${TYPE_NAMES[k]} ${known(t?.stats[n], String)}`).join(', ')}`,
    `스킬 Pt: ${known(t?.skillPt, String)}`,
    `앱의 추천: ${known(s.advice, (a) => (a.pick ? actionText(a.pick) : NONE))}`,
    ...(s.advice?.alt ? [`앱의 대안: ${actionText(s.advice.alt)}`] : []),
    `남은 ${s.purpose === 'factor' ? '' : '필수·핵심 '}힌트${joined}: ${listText(s.hints && s.hints.map((h) => h.name))}`,
    `지금 기믹: ${listText(gimmicks)}`,
  ].join('\n');
}

/** 로컬 매뉴얼·지침: 요약과 함께 붙여 넣는 고정된 글 */
export const ASSIST_GUIDE = `UMA ASSIST 지침

읽는 법
- 우마무스메 한국 서버의 육성 한 판을 앱이 화면에서 읽어 적은 기록이에요. 사용자가 직접 복사해 붙여 넣어요.
- '모름'(JSON은 null)은 읽지 못한 값이에요. 0과 달라요.
- 1~24턴은 주니어, 25~48턴은 클래식, 49~72턴은 시니어, 73턴부터는 파이널즈예요. 한 달은 전반과 후반 두 턴이에요.
- JSON의 turns는 턴 순서이고 마지막이 지금이에요. stats는 스피드, 스태미나, 파워, 근성, 지능 순서예요.
- '앱의 추천'과 '앱의 대안'은 앱의 규칙이 고른 행동이에요. 추천이 모름이면 지금 화면을 읽지 못했거나 추천을 끈 거예요.

지킬 것
- 조언만 해 주세요. 게임을 대신 조작하거나 자동으로 입력하는 방법은 다루지 않아요.
- 행동은 하나, 대안은 많아야 하나만 골라 짧은 이유를 붙여 주세요.
- 점수, 확률, 성공률을 지어내지 마세요.
- 출주표의 레이스가 있으면 그 레이스가 먼저예요.
- 모르는 값이 결정에 필요하면 짐작하지 말고 물어봐 주세요.
- 한국 서버에 아직 없는 카드, 시나리오, 일정은 확정된 것처럼 말하지 마세요.
- 닉네임, 트레이너 ID, 화면 사진은 묻지 마세요.`;
