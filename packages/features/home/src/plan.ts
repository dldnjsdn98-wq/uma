/**
 * 홈이 지금 말할 것을 정한다(T30): 문장 제목 하나, 주요 버튼 하나, 준비 단계, 나머지 할 일.
 * 순수 함수. 아직 모르는 값은 null이고, 모르는 것을 '마쳤다'고 하지 않는다.
 */
import { diffDays } from '@uma/domain/income';
import { turnLabel } from '@uma/domain/guides';
import type { RailStep } from '@uma/ui';
import { m } from './messages.ts';

export interface GoalInfo {
  /** 짧은 대회 이름(`1월 챔미`). 대회가 아니면 null */
  short: string | null;
  /** 한국 시작일 YYYY-MM-DD. 대회가 아니거나 모르면 null */
  start: string | null;
  /** 날짜가 예상인지 */
  estimated: boolean;
  ended: boolean;
}

export interface HomeInput {
  /** 오늘(KST) YYYY-MM-DD와 지금(ms) */
  today: string;
  now: number;
  /** null = 목표 없음, 'loading' = 아직 모름 */
  goal: GoalInfo | null | 'loading';
  hasOwnership: boolean | null;
  /** 본육성 덱에 카드가 한 장이라도 있는지 */
  mainDeck: boolean | null;
  /** 지금 목표의 인자작 덱을 [이 덱 쓰기]로 골랐는지 */
  factorDeck: boolean | null;
  /** 가계도 육성 단계 수와, 부모 칸 중 아직 인자 평가 개체를 잇지 않은 수 */
  planner: { steps: number; parentsLeft: number };
  /** 인자 평가 개체 수 */
  individuals: number | null;
  /** 최근 개체 이름(최근 수정 순) */
  recent: readonly string[];
  /** 하던 육성. undefined = 아직 모름, null = 없음(육성 도우미가 없는 웹판 포함) */
  run: { turn: number; updatedAt: number } | null | undefined;
  /** 육성 도우미를 쓸 수 있는 기기인지 */
  canTrain: boolean;
  /** 충분히 기다렸는지. 읽지 못한 저장소 하나 때문에 홈이 계속 불러오는 중으로 남지 않게 한다 */
  waited: boolean;
}

export interface Action {
  label: string;
  /** 이동할 경로(해시 주소의 # 뒤) */
  to: string;
}

export interface HomeRow extends Action {
  id: 'next' | 'collection' | 'breed' | 'factors' | 'individuals';
  description?: string;
  meta?: string;
}

export interface HomePlan {
  title: string;
  /** 제목 아래 한 줄. 없으면 화면이 목표의 코스와 각질을 넣는다 */
  note?: string;
  action: Action;
  /** 준비 단계. 하던 육성이 먼저일 때는 없다 */
  steps?: RailStep[];
  rows: HomeRow[];
}

type StepId = 'goal' | 'main' | 'factorDeck' | 'factors';

/** 하던 육성을 첫자리에 두는 기간. 게임에서 끝냈는데 앱만 모르는 경우가 있어 오래된 것은 내린다 */
const RUN_FRESH_MS = 2 * 24 * 60 * 60 * 1000;

/** 제목의 앞 구절: `1월 챔미까지 12일쯤,`. 날짜를 모르면 '' */
function lead(g: GoalInfo, today: string): string {
  if (!g.short || !g.start) return '';
  const days = diffDays(g.start, today);
  return days > 0 ? m.lead.until(g.short, days, g.estimated) : m.lead.now(g.short);
}

/** 준비 단계마다 마쳤는지. null = 아직 모름 */
function progress(i: HomeInput, goalDone: boolean): Record<StepId, boolean | null> {
  const { steps, parentsLeft } = i.planner;
  return {
    goal: goalDone,
    main: i.mainDeck,
    factorDeck: i.factorDeck,
    // 가계도가 있으면 부모를 모두 키웠는지, 없으면 키운 개체가 있는지로 본다
    factors: steps > 0 ? parentsLeft === 0 : i.individuals === null ? null : i.individuals > 0,
  };
}

const ORDER: readonly StepId[] = ['goal', 'main', 'factorDeck', 'factors'];

const rail = (done: Record<StepId, boolean | null>, now: StepId | null): RailStep[] =>
  ORDER.map((id) => ({
    label: m.steps[id],
    state: id === now ? 'now' : done[id] ? 'done' : 'todo',
  }));

/** 지금 할 단계의 문장과 버튼 */
function turnFor(id: StepId, i: HomeInput): Action & { sentence: string } {
  if (id === 'factors') {
    const left = i.planner.parentsLeft;
    return left > 0
      ? { ...m.turn.breed(left), to: '/planner' }
      : { ...m.turn.factors, to: '/factors' };
  }
  if (id === 'main') return { ...m.turn.main, to: '/deck/main' };
  if (id === 'factorDeck') return { ...m.turn.factorDeck, to: '/deck/factor' };
  return { ...m.turn.goal, to: '/goal?new=1' };
}

/** 홈에 보일 것. 제목을 정할 만큼 읽지 못했으면 null(불러오는 중). 목표를 모르는 동안은 끝까지 기다린다 */
export function homePlan(i: HomeInput): HomePlan | null {
  const { goal } = i;
  if (goal === 'loading') return null;
  if (i.canTrain && i.run === undefined && !i.waited) return null;

  const active = goal && !goal.ended ? goal : null;
  const done = progress(i, active !== null);
  // 지금 할 차례: 앞에서부터 처음으로 마치지 않은 단계. 모르는 단계를 만나면 기다리고, 기다려도 모르면 '아직'으로 본다
  const now = ORDER.find((id) => done[id] !== true) ?? null;
  if (now && done[now] === null && !i.waited) return null;

  const before = active ? lead(active, i.today) : '';
  const rows: HomeRow[] = [];
  const others = (skip: StepId | null) => {
    if (i.hasOwnership === false)
      rows.push({ id: 'collection', ...m.rows.collection, to: '/collection' });
    if (active && skip !== 'factors' && i.planner.parentsLeft > 0)
      rows.push({ id: 'breed', ...m.rows.breed(i.planner.parentsLeft), to: '/planner' });
    if (i.individuals === 0 && skip !== 'factors')
      rows.push({ id: 'factors', ...m.rows.factors, to: '/factors' });
    if (i.individuals)
      rows.push({
        id: 'individuals',
        ...m.rows.individuals(i.individuals, i.recent),
        to: '/factors',
      });
    return rows;
  };

  const run = i.canTrain && i.run && i.now - i.run.updatedAt <= RUN_FRESH_MS ? i.run : null;
  if (run) {
    // 준비 단계 대신 다음 할 일을 첫 행으로 남긴다
    if (now) {
      const next = turnFor(now, i);
      rows.push({
        id: 'next',
        label: next.label,
        to: next.to,
        description: before.replace(/,$/, '') || next.sentence,
      });
    }
    return {
      title: m.run.title(turnLabel(run.turn)),
      note: m.run.note,
      action: { label: m.run.action, to: '/training' },
      rows: others(now),
    };
  }

  if (goal?.ended)
    return {
      title: m.ended.title(goal.short),
      note: '',
      action: { label: m.ended.action, to: '/goal?new=1' },
      steps: rail(done, 'goal'),
      rows: others(null),
    };

  if (!now)
    return {
      title: before ? `${before}\n${m.done.sentence}` : m.done.sentence,
      action: i.canTrain
        ? { label: m.done.train, to: '/training' }
        : { label: m.done.runners, to: '/runners' },
      steps: rail(done, null),
      rows: others(null),
    };

  const turn = turnFor(now, i);
  return {
    title: before ? `${before}\n${turn.sentence}` : turn.sentence,
    ...(goal ? {} : { note: '' }),
    action: { label: turn.label, to: turn.to },
    steps: rail(done, now),
    rows: others(now),
  };
}

/** 가계도 육성 단계 → 아직 인자 평가 개체를 잇지 않은 부모 칸 수. 순수 */
export function parentsLeft(
  steps: readonly {
    parents: readonly [string | null, string | null];
    parentIndividuals: readonly [string | null, string | null];
  }[],
): number {
  let n = 0;
  for (const s of steps)
    for (const j of [0, 1] as const) if (s.parents[j] && !s.parentIndividuals[j]) n++;
  return n;
}

/** 대회 이름을 홈 제목에 넣을 만큼 줄인다: `1월 챔피언스 미팅 CLASSIC (예상)` → `1월 챔미`. 모르는 꼴이면 그대로 */
export function shortCompetition(name: string): string {
  const month = /^\d{1,2}월/.exec(name)?.[0];
  if (month && name.includes('챔피언스 미팅')) return `${month} 챔미`;
  if (month && name.includes('리그 오브 히어로')) return `${month} 리그`;
  return name.replace(/\s*\(예상\)$/, '');
}
