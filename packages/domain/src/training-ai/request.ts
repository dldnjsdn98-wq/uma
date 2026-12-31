/**
 * AI에게 보낼 내용(TRN-17). 여기서 만드는 글이 보내는 것의 전부다. 읽은 숫자와 게임 안의 이름만 넣는다.
 * 넣지 않는 것: 화면 사진, 읽은 글자 원문(목표 칸·이벤트 제목), 닉네임, 트레이너 ID, 보유 목록, 부모, 기기 정보, 다른 육성의
 * 기록. 새 값을 더하면 `request.test.ts`가 고정한 글이 달라져 실패한다
 */
import {
  isAction,
  isKey,
  litTrainings,
  pressedFacts,
  scenarioPlan,
  turnActions,
  usesTargets,
  type AdviceGroup,
  type AdviceInput,
  type TrainingFacts,
  type TrainingMenuRead,
  type TurnAction,
  type TurnPlan,
} from '../training-advice/index.ts';
import { joinedAt, STAT_KEYS, type StatName } from '../training/index.ts';
import { systemText, type Criterion } from './knowledge.ts';
import { actionName, MOOD_NAMES, STAT_NAMES, turnName } from './words.ts';

export interface AskInput {
  advice: AdviceInput;
  /** 사용자가 추천에서 끈 종류. 그 행동은 고를 수 있는 것에서도 뺀다 */
  off?: ReadonlySet<AdviceGroup>;
  plan: Pick<TurnPlan, 'pick' | 'alt'>;
  /** 화면에 보인 앱의 이유(`choiceText`) */
  told: { pick: string | null; alt: string | null };
  /** 게임 안의 이름. 모르면 undefined */
  names: {
    scenario: string | null;
    card: (id: string) => string | undefined;
    support: (id: string) => string | undefined;
  };
  criteria?: readonly Criterion[];
}

export interface AskRequest {
  /** 앞부분. 시나리오와 목적이 같으면 늘 같다 */
  system: string;
  /** 이번 턴 */
  input: string;
  schema: typeof ANSWER_SCHEMA;
  /** 번호(1부터) 순의 행동. 답의 번호를 되돌릴 때 쓴다 */
  actions: readonly TurnAction[];
  /** 이유의 숫자를 확인할 값들: 행동의 번호를 뺀 이번 턴의 글 */
  facts: string;
}

/**
 * 답의 모양. 후보의 수가 달라도 같다: 모양이 바뀌면 앞부분의 캐시가 깨질 수 있다. 번호의 범위와 이유의 길이는 `readAnswer`가
 * 확인한다. '없음'은 null이 아니라 0이다(제공자마다 null을 적는 법이 다르다)
 */
export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    pick: { type: 'integer' },
    alt: { type: 'integer' },
    reason: { type: 'string' },
  },
  required: ['pick', 'alt', 'reason'],
  additionalProperties: false,
} as const;

const UNKNOWN = '모름';
/** 사용자가 고칠 수 있는 이름(기믹)과 공략의 이름이 줄을 깨거나 너무 길지 않게 한다 */
const NAME_MAX = 40;
const clean = (name: string) => {
  const one = name.replace(/[\p{C}\p{Z}]+/gu, ' ').trim();
  const chars = [...one];
  return chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX).join('')}…` : one;
};
const known = <T>(v: T | null | undefined, text: (v: T) => string) =>
  v == null ? UNKNOWN : text(v);
const statList = (xs: readonly [StatName, number | null][]) =>
  xs.map(([s, v]) => `${STAT_NAMES[s]} ${v ?? UNKNOWN}`).join(', ');
const section = (title: string, lines: readonly string[]) =>
  lines.length ? [[`# ${title}`, ...lines].join('\n')] : [];

/** 고를 수 있는 행동이 없거나 턴을 모르면 null: 물어볼 수 없다 */
export function askRequest(i: AskInput): AskRequest | null {
  const { advice } = i;
  const actions = turnActions(advice, i.off ?? new Set());
  if (!advice.turn || !actions.length) return null;
  const turn = [
    ...section('육성', runLines(i)),
    ...section('이번 턴', turnLines(advice)),
    ...section('훈련', trainingLines(advice)),
    ...section('앱의 추천', toldLines(i, actions)),
  ];
  const choices = (line: (a: TurnAction, k: number) => string) =>
    [...turn, ...section('고를 수 있는 행동', actions.map(line))].join('\n\n');
  return {
    system: systemText({
      scenarioId: advice.scenarioId,
      factorRun: !!advice.factorRun,
      ...(i.criteria ? { criteria: i.criteria } : {}),
    }),
    input: choices((a, k) => `${k + 1}. ${actionName(a)}`),
    schema: ANSWER_SCHEMA,
    actions,
    facts: choices(actionName),
  };
}

/** 육성 내내 거의 그대로인 것 */
function runLines({ advice: i, names }: AskInput): string[] {
  const { deck } = i.state;
  const supports = deck.supports.flatMap((id) => (id ? [names.support(id) ?? UNKNOWN] : []));
  const targets = usesTargets(i) ? i.targetStats : null;
  return [
    `시나리오: ${names.scenario ?? UNKNOWN}`,
    `목적: ${i.factorRun ? '인자작' : '본육성'}`,
    `육성마: ${known(deck.trainee, (id) => names.card(id) ?? UNKNOWN)}`,
    `서포트: ${supports.length ? supports.join(', ') : UNKNOWN}`,
    ...(targets
      ? [
          `목표 스탯: ${statList(STAT_KEYS.flatMap((s) => (targets[s] == null ? [] : [[s, targets[s]]])))}`,
        ]
      : []),
  ];
}

const GOAL = { done: '달성', entry: '출전 조건 달성', none: null } as const;

function turnLines(i: AdviceInput): string[] {
  const t = i.turn!;
  const goal = t.goal?.status;
  const goalText =
    goal === 'short'
      ? t.goal!.fansLeft == null
        ? '팬 수가 모자람(몇 명인지 모름)'
        : `팬 수가 ${t.goal!.fansLeft}명 모자람`
      : goal
        ? GOAL[goal]
        : null;
  const hints = (i.missing ?? [])
    .filter((x) => !x.gone && (i.factorRun || isKey(i, x.skillId)))
    .flatMap((x) => i.skills?.byId(x.skillId)?.name ?? []);
  const caps = STAT_KEYS.flatMap((s, k): [StatName, number][] => {
    const cap = t.statCaps?.[k];
    return cap == null ? [] : [[s, cap]];
  });
  const next = i.state.entries.find((e) => e.turn > t.turn);
  return [
    `시기: ${turnName(t.turn)}`,
    `목표 레이스까지: ${known(t.turnsLeft, (n) => `${n}턴`)}`,
    ...(goalText ? [`목표: ${goalText}`] : []),
    `체력: ${known(t.energy, (e) => `${e}%`)}`,
    `의욕: ${known(t.mood, (m) => MOOD_NAMES[m])}`,
    `스탯: ${statList(STAT_KEYS.map((s, k) => [s, t.stats[k] ?? null]))}`,
    ...(caps.length ? [`스탯 상한: ${statList(caps)}`] : []),
    `스킬 Pt: ${known(t.skillPt, String)}`,
    ...(hints.length
      ? [
          `${i.factorRun ? '' : '필수·핵심 가운데 '}아직 못 받은 힌트${joinedAt(i.state) == null ? '' : '(육성 중간부터 읽어 이미 받았을 수 있음)'}: ${hints.join(', ')}`,
        ]
      : []),
    ...(next ? [`다음 출주표: ${turnName(next.turn)}`] : []),
    ...(i.gimmicks ?? []).map((g) => `이번 턴의 시나리오 공략: ${clean(g.name)}`),
  ];
}

function trainingLines(i: AdviceInput): string[] {
  const reads = new Map((i.menus ?? []).map((r) => [r.selected, r]));
  const plan = scenarioPlan([...reads.values()]);
  return [
    ...pressedFacts(i).map((f) => trainingLine(f, reads.get(f.stat)!)),
    ...(i.specialGains ? [specialLine(i.specialGains)] : []),
    ...litTrainings(i).map(
      (x) =>
        `${STAT_NAMES[x.stat]}(안 눌러 봄): ${[...(x.friendship ? ['우정 훈련'] : []), ...(x.hint ? ['힌트 표시'] : [])].join(', ')}`,
    ),
    ...(plan?.done ? ['건설 계획: 이미 채움'] : []),
    ...(plan?.evalTurns != null ? [`평가회까지: ${plan.evalTurns}턴`] : []),
  ];
}

const gainList = (gains: readonly (number | null)[]) => {
  const list = STAT_KEYS.flatMap((s, k): [StatName, number | null][] =>
    gains[k] === 0 ? [] : [[s, gains[k] ?? null]],
  );
  return `상승 ${list.length ? statList(list) : '없음'}`;
};

const specialLine = ({ gains, skillPt, buildPt }: NonNullable<AdviceInput['specialGains']>) =>
  `섬 특훈(눌러 봄): ${[
    gainList(gains),
    `스킬 Pt ${skillPt ?? UNKNOWN}`,
    ...(buildPt != null ? [`발전 Pt ${buildPt}`] : []),
  ].join(', ')}`;

function trainingLine(f: ReturnType<typeof pressedFacts>[number], read: TrainingMenuRead): string {
  const { island } = read;
  const missed = (p: TrainingFacts['unknown'][number]) => f.unknown.includes(p);
  const to = island?.goal === 'ticket' ? '특훈권까지' : '계획 완성까지';
  return `${STAT_NAMES[f.stat]}: ${[
    gainList(read.gains),
    `스킬 Pt ${f.skillPt ?? UNKNOWN}`,
    `실패율 ${known(f.failRate, (n) => `${n}%`)}`,
    ...(f.friendship
      ? [
          f.friends == null
            ? '우정 훈련(서포트가 몇 명인지 모름)'
            : `우정 훈련 ${f.friends}명${missed('friendship') ? ' 이상' : ''}`,
        ]
      : missed('friendship')
        ? [`우정 훈련인지 ${UNKNOWN}`]
        : []),
    ...(f.bond ? [`우정을 쌓을 서포트 ${f.bond}명${f.bondMore ? ' 이상' : ''}`] : []),
    ...(f.mark ? ['힌트 표시'] : f.mark == null ? [`힌트 표시 ${UNKNOWN}`] : []),
    ...(island?.gain != null ? [`발전 Pt ${island.gain}`] : []),
    ...(island?.goal && island.left != null
      ? [island.left ? `그 뒤 ${to} ${island.left}` : `이번에 ${to} 채움`]
      : []),
    ...(read.islandSpecial?.state === 'ready'
      ? [`섬 특훈의 우정 훈련 ${known(read.islandSpecial.friends, (n) => `${n}명`)}`]
      : []),
  ].join(', ')}`;
}

function toldLines({ plan, told }: AskInput, actions: readonly TurnAction[]): string[] {
  return (['pick', 'alt'] as const).flatMap((role) => {
    const choice = plan[role];
    const names = choice ? actions.filter((a) => isAction(choice, a)).map(actionName) : [];
    if (!names.length) return [];
    const why = told[role];
    return [
      `${role === 'pick' ? '추천' : '대안'}: ${names.join(' 또는 ')}${why ? `. ${clean(why)}` : ''}`,
    ];
  });
}
