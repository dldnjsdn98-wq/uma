/**
 * 지금 이벤트에서 권할 선택지 하나와 이유(TRN-15). 순수 계산, 문구는 화면이 만든다.
 *
 * 점수로 합치지 않고 위에서부터 견준다. 한 줄에서 하나로 좁혀지면 그 줄이 이유다. 여럿이 똑같이 앞서면 그것들만
 * 다음 줄에서 견주고, 끝까지 좁혀지지 않으면 권하지 않는다:
 * 시나리오 공략 → 못 받은 필수·핵심 힌트(인자작이면 못 받은 힌트 모두) → 뒤 단계의 핵심 힌트 → 낮은 체력 → 낮은 의욕 → 목표에 모자란 스탯 →
 * 스킬 Pt(모자랄 때. 인자작이면 늘). 신년 이벤트는 체력이 넉넉하면 Pt나 모자란 스탯이다.
 * 덱에서 정한 선택지(TRN-11)가 있으면 그것이 답이므로 권하지 않는다.
 */
import type { EventReward } from '@uma/schema/data';
import type { SkillGrade } from '@uma/schema/goal';
import type { BudgetSkills } from '../budget/index.ts';
import { chainOrder, choiceResults, endsChain } from '../event-chain/index.ts';
import { variesByCard, type EventIndex, type IndexedEvent } from './catalog.ts';
import { cardOf, eventStatus, isOver } from './event-progress.ts';
import type { TrainingState } from './session.ts';
import { similarity, STAT_KEYS, textKey, type Mood, type StatName } from './text.ts';
import { learnedSkills } from './views.ts';

/** 이유에 든 스킬 가운데 가장 높은 등급. any = 필수·핵심이 아닌 것뿐(인자작에만) */
export type HintGrade = 'required' | 'core' | 'any';

export type ChoiceReason =
  /** 시나리오 기믹 공략(GDE-04)이 권하는 선택지. name = 공략 이름 */
  | { kind: 'guide'; name: string }
  /** 아직 못 받은 스킬의 힌트. 필수가 하나라도 있으면 grade는 required이고 names의 앞이 필수다 */
  | { kind: 'hint'; grade: HintGrade; names: string[] }
  /** 연속 이벤트가 이어져 뒤 단계의 필수·핵심 스킬이 남는다. grade는 names의 앞의 것 */
  | { kind: 'chain'; grade: HintGrade; names: string[] }
  | { kind: 'energy'; energy: number; gain: number }
  | { kind: 'mood'; mood: Mood }
  /** 목표에 모자란 스탯을 채우는 양(많이 채우는 순) */
  | { kind: 'stat'; fills: { stat: StatName; gain: number }[] }
  /** 적어도 받는 스킬 Pt. short = 마지막에 읽은 Pt로는 핵심 스킬을 살 Pt가 모자람 */
  | { kind: 'skillPt'; gain: number; short: boolean };

export interface ChoiceAdvice {
  choiceIndex: number;
  reason: ChoiceReason;
  /** 결과가 갈리거나 조건이 붙어 이유의 것을 못 받을 수 있음 */
  branched: boolean;
  /** 이 선택지의 해로운 효과. 권하면서 숨기지 않는다. statuses에는 불리한 스킬도 들어 있다 */
  harm: { chainEnds: 'sure' | 'maybe' | null; statuses: string[] };
}

export interface ChoiceAdviceInput {
  state: TrainingState;
  events: EventIndex | null;
  tiers: BudgetSkills | null;
  gradeOf: (skillId: string) => SkillGrade | null;
  /** 받지 않을 스킬(인자작 덱의 [빼기], 같은 계열까지) */
  excluded?: ReadonlySet<string>;
  /** 지금 시점의 시나리오 기믹(앞의 선택이 우선) */
  gimmicks?: readonly { name: string; choices: readonly string[] }[];
  /** 지금 체력(0~100)과 의욕. 이벤트가 뜬 지금의 값을 모르면 null */
  energy: number | null;
  mood: Mood | null;
  /** 목표에 모자란 스탯(`shortfalls`). 목표의 주자가 아니거나 모르면 null */
  gaps: readonly { stat: StatName; gap: number }[] | null;
  /** 목표 스탯을 쓰는 육성인데 지금 스탯을 못 읽어 `gaps`가 null임 */
  gapsUnread?: boolean;
  /** 받은 힌트의 스킬을 사는 데 모자란 Pt(`pointGap`). 이벤트 화면에는 Pt가 없어 마지막에 읽은 값으로 센 것이다. 모르면 null */
  ptGap?: number | null;
  /** 인자작이면 필수·핵심이 아니어도 못 받은 힌트를 모두 세고, 스탯은 보지 않는다 */
  factorRun?: boolean;
}

/** 훈련이 실패할 수 있는 체력. 추천 행동(TRN-13)의 `FAIL_ENERGY`와 같은 근거다 */
const LOW_ENERGY = 50;
const LOW_MOODS: readonly (Mood | null)[] = ['bad', 'worst'];
/** 회복하는 체력의 차이가 이보다 작으면 어느 쪽이 분명히 낫다고 하지 않는다 */
const CLEAR_ENERGY = 5;
/** 스탯은 이만큼 더 채워야 하고, 다른 선택지보다 체력을 이만큼 이상 덜 받으면(더 쓰면) 권하지 않는다 */
const CLEAR_STAT = 10;
/** 스킬 Pt도 이만큼은 더 받아야 한다. 출처가 없어 스탯과 같은 값으로 두었다 */
const CLEAR_PT = 10;
/** 결과가 운으로 갈리는 이름. 그 밖의 이름(컨디션별, 편성별, 앞 선택지별)은 정해져 있지만 앱이 모르는 조건이다 */
const CHANCE = /^또는$|성공|실패/;
/** 공략의 글자와 선택지 문구가 같다고 볼 비슷함 */
const SAME_LABEL = 0.8;
/** 곧바로 배우는 불리한 스킬(이벤트 자료의 이름). ×로 끝나는 것도 불리하다 */
const BAD_SKILLS: ReadonlySet<string> = new Set(['소심한 성격', '공회전']);
/** 걸리면 손해인 상태(이벤트 자료의 이름) */
export const BAD_STATUSES: ReadonlySet<string> = new Set([
  '살찜 주의',
  '훈련 미숙',
  '땡땡이 기질',
  '밤샘 습관',
]);

type Rewards = readonly EventReward[];
interface Option {
  index: number;
  label: string | null;
  /** 이 가운데 하나를 받는다 */
  results: Rewards[];
  /** 그 결과에서 연속 이벤트가 끊기는지 */
  ends: boolean[];
  /** 어느 결과를 받을지가 앱이 모르는 조건에 달렸음 */
  unknown: boolean;
  harm: ChoiceAdvice['harm'];
}
interface Step {
  best: Option[];
  reason: (o: Option) => ChoiceReason;
  branched?: (o: Option) => boolean;
}

export function choiceAdvice(i: ChoiceAdviceInput): ChoiceAdvice | null {
  const { state, events } = i;
  const cur = state.current;
  if (!events || !cur?.eventId || !cur.sure || state.ended) return null;
  // 결과를 읽었거나 지나간 이벤트는 이미 고른 것이다
  if (cur.results?.length || state.reads[cur.eventId]?.got.length) return null;
  if (isOver(state, cur.eventId)) return null;
  const ev = events.byId(cur.eventId);
  if (!ev || variesByCard(events, ev)) return null;
  // 덱에서 정한 선택지는 지금 자료와 맞지 않더라도 사용자가 정한 것이다
  if (state.planned.some((p) => p.eventId === cur.eventId && !p.auto)) return null;
  const options = optionsOf(ev);
  if (options.length < 2) return null;

  const rules = [hintStep, chainStep, energyStep, moodStep, newYearStep, statStep, pointStep];
  const guided = guideChoice(i, ev, options);
  if (guided) return guided;
  let left = options;
  for (const rule of rules) {
    const step = rule(i, ev, left, options);
    // 모두 같으면 이 줄로는 가릴 수 없다
    if (!step || step.best.length === left.length) continue;
    left = step.best;
    const [pick] = left;
    if (left.length > 1 || !pick) continue;
    const reason = step.reason(pick);
    // 힌트가 아니라 체력이나 스탯이 이유이면, 해로운 효과를 무릅쓸 만큼 분명히 낫지는 않다
    const { chainEnds, statuses } = pick.harm;
    if (reason.kind !== 'hint' && statuses.length) return null;
    if (reason.kind !== 'hint' && reason.kind !== 'chain' && chainEnds) return null;
    return {
      choiceIndex: pick.index,
      reason,
      branched: step.branched?.(pick) ?? false,
      harm: pick.harm,
    };
  }
  return null;
}

/** 고를 수 있는 선택지. 결과가 없거나 해석하지 못한 문구가 있는 선택지가 있으면 견줄 수 없으므로 빈 목록 */
function optionsOf(ev: IndexedEvent): Option[] {
  const { choices } = ev.event;
  const known = choices.every(
    (c) =>
      c.kind === 'choice' &&
      c.outcomes.some((o) => o.rewards.length) &&
      c.outcomes.every((o) => !o.raw.length),
  );
  if (!known) return [];
  return choices.map((c) => {
    const { results, extras } = choiceResults(c);
    const all = [...results, ...extras].flatMap((o) => o.rewards);
    const ends = results.filter(endsChain).length;
    const statuses = all.flatMap((r) => {
      if (r.type === 'status') return r.gain && BAD_STATUSES.has(r.nameKo) ? [r.nameKo] : [];
      if (r.type !== 'skill') return [];
      return r.nameKo.endsWith('×') || BAD_SKILLS.has(r.nameKo) ? [r.nameKo] : [];
    });
    return {
      index: c.index,
      label: c.label,
      results: results.map((o) => o.rewards),
      ends: results.map(endsChain),
      unknown: results.some((o) => o.when !== null && !CHANCE.test(o.when)),
      harm: {
        chainEnds:
          ends > 0 && ends === results.length
            ? 'sure'
            : ends > 0 || extras.some(endsChain)
              ? 'maybe'
              : null,
        statuses: [...new Set(statuses)],
      },
    };
  });
}

/** 공략의 추천 선택과 문구가 맞는 선택지. 공략이 여럿을 적었으면 앞의 것이 먼저다 */
function guideChoice(i: ChoiceAdviceInput, ev: IndexedEvent, options: Option[]) {
  // 공통 이벤트는 육성마마다 문구가 달라 화면에서 읽은 글자로도 본다
  const read = i.state.current!.choices;
  const labels = options.map((o, k) => [
    o.label,
    read.length === options.length && ev.owner.kind === 'common' ? read[k]! : null,
  ]);
  for (const g of i.gimmicks ?? [])
    for (const text of g.choices) {
      const key = textKey(text);
      // 이름이 긴 문장에 들어 있기만 한 것은 다른 이벤트의 문구일 수 있다
      const isSame = (l: string) =>
        Math.abs(l.length - key.length) <= 2 && similarity(l, key) >= SAME_LABEL;
      const same = options.filter((_, k) => labels[k]!.some((l) => l && isSame(textKey(l))));
      const [pick] = same;
      if (pick && same.length === 1)
        return {
          choiceIndex: pick.index,
          reason: { kind: 'guide' as const, name: g.name },
          branched: false,
          harm: pick.harm,
        };
    }
  return null;
}

/** 0 = 필수, 1 = 핵심, 2 = 나머지 */
type Rank = 0 | 1 | 2;
type Wanted = ReadonlyMap<string, { name: string; rank: Rank }>;
const GRADE_NAMES = ['required', 'core', 'any'] as const;

/** 못 받은 필수·핵심 스킬(인자작이면 못 받은 스킬 모두) id → 이름. 이미 받은 힌트와 배운 스킬은 뺀다 */
function wanted(i: ChoiceAdviceInput) {
  const learned = learnedSkills(i.state, i.tiers);
  /** 불리한 스킬은 받을 것이 아니다 */
  const weak = (id: string, name: string) =>
    BAD_SKILLS.has(name) || name.endsWith('×') || i.tiers?.byId(id)?.harm === 'penalty';
  return (rewards: Rewards): Map<string, { name: string; rank: Rank }> => {
    const out = new Map<string, { name: string; rank: Rank }>();
    for (const r of rewards) {
      if ((r.type !== 'skillHint' && r.type !== 'skill') || !r.skillId) continue;
      const grade = i.gradeOf(r.skillId);
      const key = grade === 'required' || grade === 'core';
      if (!key && (!i.factorRun || weak(r.skillId, r.nameKo))) continue;
      if (learned.has(r.skillId) || (i.state.hints[r.skillId]?.hintLv ?? 0) > 0) continue;
      if (i.excluded?.has(r.skillId)) continue;
      out.set(r.skillId, {
        name: r.nameKo,
        rank: grade === 'required' ? 0 : key ? 1 : 2,
      });
    }
    return out;
  };
}
/** 필수, 핵심 순의 이름 */
const namesOf = (skills: Wanted) =>
  [...skills.values()].sort((a, b) => a.rank - b.rank).map((s) => s.name);

const hasRequired = (skills: Wanted) => [...skills.values()].some((s) => s.rank === 0);
const gradeName = (skills: Wanted) =>
  GRADE_NAMES[Math.min(...[...skills.values()].map((s) => s.rank))]!;

type Rule = (
  i: ChoiceAdviceInput,
  ev: IndexedEvent,
  left: Option[],
  all: readonly Option[],
) => Step | null;

/** 필수 힌트가 많은 쪽 → 핵심 힌트가 많은 쪽 → (인자작) 나머지 힌트가 많은 쪽 → 결과가 갈리지 않는 쪽 */
const hintStep: Rule = (i, ev, left) => {
  const want = wanted(i);
  const later = laterSkills(i, ev);
  // 인자작은 되도록 많이 받는 것이 목적이다. 끊는 선택지가 있으면, 끊지 않는 쪽에 뒤 단계에서 받을 것을 더한다
  const further = i.factorRun && left.some((o) => o.harm.chainEnds) ? reach(i, ev) : null;
  const total = (o: Option, best: Wanted, each: readonly Wanted[]) => {
    if (!further) return count(best);
    return each
      .map((x, k) => {
        const got = o.unknown ? best : x;
        return count(o.ends[k] ? got : further(got));
      })
      .reduce((a, b) => (compare(b, a) > 0 ? b : a));
  };
  // 모두 같으면 지금 받는 쪽이다. 끊지 않아도 뒤에서 받는 것은 끊을 이유가 아니다
  const own = (o: Option, best: Wanted) =>
    count(o.harm.chainEnds ? new Map([...best].filter(([id]) => !later.has(id))) : best);
  const rows = left.map((o) => {
    // 연속 이벤트를 끊어야 받는 힌트가 뒤 단계에도 남아 있거나, 끊으면 필수를 잃으면서 핵심만 받는 것은 이득이 아니다
    const pick = (rewards: Rewards) => {
      const got = want(rewards);
      // 인자작은 뒤 단계에서 받을 것까지 더해 견준다(아래)
      if (!o.harm.chainEnds || i.factorRun) return got;
      for (const id of later.keys()) got.delete(id);
      return hasRequired(later) && !hasRequired(got) ? want([]) : got;
    };
    // 갈리는 결과는 함께 받지 못한다: 가장 많이 받는 결과로 센다
    const each = o.results.map(pick);
    const best = each.reduce((a, b) => (compare(count(b), count(a)) > 0 ? b : a));
    // 조건에 달렸는데 그 조건을 모르면 어느 쪽에서나 받는 것만 센다
    if (o.unknown)
      for (const id of [...best.keys()]) if (!each.every((x) => x.has(id))) best.delete(id);
    const sure = o.results.every((r) => {
      // 확률로 받는 것은 못 받을 수 있다
      const got = pick(r.filter((x) => !('random' in x)));
      return [...best.keys()].every((id) => got.has(id));
    });
    return { o, best, sure, key: [...total(o, best, each), ...own(o, best), Number(sure)] };
  });
  const top = rows.reduce((a, b) => (compare(b.key, a.key) > 0 ? b : a));
  if (!top.best.size) return null;
  const row = (o: Option) => rows.find((x) => x.o === o)!;
  return {
    best: rows.filter((r) => compare(r.key, top.key) === 0).map((r) => r.o),
    reason: (o) => {
      const { best } = row(o);
      return { kind: 'hint', grade: gradeName(best), names: namesOf(best) };
    },
    branched: (o) => !row(o).sure,
  };
};
const count = (skills: Wanted) =>
  [0, 1, 2].map((rank) => [...skills.values()].filter((s) => s.rank === rank).length);
/** 앞 칸부터 견준다 */
const compare = (a: readonly number[], b: readonly number[]) =>
  a.map((v, k) => v - b[k]!).find((d) => d !== 0) ?? 0;

/** 이 카드의 연속 이벤트에서 지금보다 뒤에 남은 것 */
function laterEvents(i: ChoiceAdviceInput, ev: IndexedEvent): IndexedEvent[] {
  const at = chainOrder(ev.event);
  const card = cardOf(ev);
  if (at === null || !card) return [];
  const status = eventStatus(i.state, i.events!);
  return i.events!.all.filter(
    (x) => cardOf(x) === card && (chainOrder(x.event) ?? -1) > at && status(x) === 'left',
  );
}

/** 뒤 단계에 남은 못 받은 핵심 스킬(인자작이면 못 받은 스킬 모두) */
const laterSkills = (i: ChoiceAdviceInput, ev: IndexedEvent) =>
  wanted(i)(
    laterEvents(i, ev).flatMap((x) =>
      x.event.choices.flatMap((c) => c.outcomes.flatMap((o) => o.rewards)),
    ),
  );

/** have를 받고 연속 이벤트를 이어 갈 때 많아야 받는 것. 이벤트마다 선택지의 결과 하나이고, 끊는 결과를 고르면 거기서 끝난다 */
function reach(i: ChoiceAdviceInput, ev: IndexedEvent): (have: Wanted) => Wanted {
  const want = wanted(i);
  const steps = laterEvents(i, ev)
    .sort((a, b) => chainOrder(a.event)! - chainOrder(b.event)!)
    .map((x) =>
      x.event.choices.flatMap((c) => {
        const { results, extras } = choiceResults(c);
        // 조건이 맞아야 더해 받는 것도 받을 수 있는 것으로 센다
        const more = extras.flatMap((o) => o.rewards);
        return results.map((o) => ({ got: want([...o.rewards, ...more]), ends: endsChain(o) }));
      }),
    );
  const from = (at: number, have: Wanted): Wanted =>
    (steps[at] ?? [])
      .map(({ got, ends }) => {
        const sum = new Map([...have, ...got]);
        return ends ? sum : from(at + 1, sum);
      })
      .reduce((a, b) => (compare(count(b), count(a)) > 0 ? b : a), have);
  return (have) => from(0, have);
}

/** 뒤 단계에 못 받은 핵심 스킬이 남았으면 연속 이벤트를 끊지 않는 쪽 */
const chainStep: Rule = (i, ev, left) => {
  if (!left.some((o) => o.harm.chainEnds)) return null;
  const skills = laterSkills(i, ev);
  if (!skills.size) return null;
  const risk = (o: Option) => (o.harm.chainEnds === 'sure' ? 2 : o.harm.chainEnds ? 1 : 0);
  const least = Math.min(...left.map(risk));
  return {
    best: left.filter((o) => risk(o) === least),
    reason: () => ({ kind: 'chain', grade: gradeName(skills), names: namesOf(skills) }),
    branched: () => least > 0,
  };
};

/** 적어도 이만큼은 받는다. 확률로 받는 것은 이득이면 세지 않고 손해면 센다 */
const low = (r: { value: number; max?: number | undefined; random?: true | undefined }) => {
  const least = Math.min(r.value, r.max ?? r.value);
  return r.random ? Math.min(0, least) : least;
};
/** 어느 결과에서나 받는 양(가장 적은 값). 조건이 맞아야 더해 받는 것은 세지 않는다 */
const sureGain = (o: Option, of: (r: EventReward) => number) =>
  Math.min(...o.results.map((rewards) => rewards.reduce((n, r) => n + of(r), 0)));
const energyGain = (o: Option) => sureGain(o, (r) => (r.type === 'energy' ? low(r) : 0));
const moodGain = (o: Option) => sureGain(o, (r) => (r.type === 'mood' ? low(r) : 0));
/** 다른 선택지보다 의욕을 잃는지 */
const losesMood = (pick: Option, left: readonly Option[]) =>
  left.some((o) => moodGain(o) > moodGain(pick));
const near = (left: Option[], gain: (o: Option) => number, gap: number) => {
  const top = Math.max(...left.map(gain));
  return top >= gap ? left.filter((o) => gain(o) > top - gap) : null;
};

/** 체력이 낮으면 더 회복하는 쪽 */
const energyStep: Rule = ({ energy }, _, left) => {
  if (energy === null || energy > LOW_ENERGY) return null;
  const best = near(left, energyGain, CLEAR_ENERGY);
  if (best?.length === 1 && losesMood(best[0]!, left)) return null;
  return best && { best, reason: (o) => ({ kind: 'energy', energy, gain: energyGain(o) }) };
};

/** 의욕이 낮으면 올려 주는 쪽 */
const moodStep: Rule = ({ mood }, _, left) => {
  if (!mood || !LOW_MOODS.includes(mood)) return null;
  const best = near(left, moodGain, 1);
  return best && { best, reason: () => ({ kind: 'mood', mood }) };
};

const statGain = (o: Option, stat: StatName) =>
  sureGain(o, (r) => (r.type === 'stat' && (r.stat === stat || r.stat === 'all') ? low(r) : 0));
/** 다른 선택지가 체력을 많이 아끼거나 의욕을 지킴 */
const costsMore = (pick: Option, left: readonly Option[]) =>
  left.some((o) => energyGain(o) - energyGain(pick) >= CLEAR_STAT) || losesMood(pick, left);

/** 목표에 모자란 스탯을 더 채우는 쪽. 다른 선택지가 체력을 많이 아끼거나 의욕을 지키면 분명히 낫다고 하지 않는다 */
const statStep: Rule = ({ gaps, factorRun }, _, left) => {
  if (factorRun || !gaps?.length) return null;
  const fills = (o: Option) =>
    gaps
      .map(({ stat, gap }) => {
        const gain = statGain(o, stat);
        return { stat, gain: Math.min(gain, gap) };
      })
      .filter((f) => f.gain !== 0)
      .sort((a, b) => b.gain - a.gain);
  const total = (o: Option) => fills(o).reduce((n, f) => n + f.gain, 0);
  const best = near(left, total, CLEAR_STAT);
  if (!best) return null;
  if (best.length === 1 && costsMore(best[0]!, left)) return null;
  return {
    best,
    reason: (o) => ({ kind: 'stat', fills: fills(o).filter((f) => f.gain > 0) }),
  };
};

/** 해마다 1월 전반의 이벤트. 체력·스탯·스킬 Pt 가운데 하나를 고른다. 시나리오와 관계없이 온다 */
const NEW_YEAR: ReadonlySet<string> = new Set(
  ['신년 포부', '새해 포부', '새해 첫 참배'].map(textKey),
);
/**
 * 신년에 체력이 넉넉하면 체력을 아낀다고 보지 않고 Pt나 모자란 스탯을 고른다. 육성 실황 58편(17명, 2026-12-26,
 * `tools/live-runs/data`)에서 고르기 직전의 체력을 되짚은 것: 50보다 많은 88번은 Pt 66·체력 13·스탯 9, 50 이하 21번은 체력 17·Pt 4
 */
const newYearStep: Rule = ({ energy, gaps, gapsUnread, ptGap, factorRun }, ev, left) => {
  if (energy === null || energy <= LOW_ENERGY || !NEW_YEAR.has(textKey(ev.event.nameKo)))
    return null;
  const points = (o: Option) => sureGain(o, (r) => (r.type === 'skillPt' ? low(r) : 0));
  const fills = (o: Option) =>
    (factorRun ? [] : (gaps ?? []))
      .map(({ stat, gap }) => ({ stat, gain: Math.min(statGain(o, stat), gap) }))
      .filter((f) => f.gain > 0)
      .sort((a, b) => b.gain - a.gain);
  const total = (o: Option) => fills(o).reduce((n, f) => n + f.gain, 0);
  // Pt가 모자라지 않은 것을 알면 조금이라도 모자란 스탯을 채우는 쪽이 낫다
  const stats = ptGap ? null : near(left, total, ptGap === 0 ? 1 : CLEAR_STAT);
  if (stats) return { best: stats, reason: (o) => ({ kind: 'stat', fills: fills(o) }) };
  // 스탯이 얼마나 모자란지 모르면 Pt가 낫다고 하지 않는다
  if (gapsUnread && !ptGap && !factorRun) return null;
  const best = near(left, points, CLEAR_PT);
  return best && { best, reason: (o) => ({ kind: 'skillPt', gain: points(o), short: !!ptGap }) };
};

/**
 * 스킬 Pt를 더 받는 쪽. 앞에서 빠진 것까지 모든 선택지와 견줘, 스탯을 많이 주거나(인자작은 스탯을 보지 않는다) 좋은 상태를
 * 주거나 살 스킬의 힌트 Lv을 올리는(값이 싸진다) 것이 있으면 분명히 낫다고 하지 않는다
 */
const pointStep: Rule = (i, _, left, all) => {
  const { ptGap, factorRun, gaps } = i;
  if (!factorRun && !ptGap) return null;
  const points = (o: Option) => sureGain(o, (r) => (r.type === 'skillPt' ? low(r) : 0));
  const best = near(left, points, CLEAR_PT);
  if (!best) return null;
  if (best.length === 1) {
    const pick = best[0]!;
    // 어느 스탯이 오를지 모르거나 목표 스탯을 모르면 쓸모가 있을 수 있다
    const anyStat = (o: Option) =>
      sureGain(o, (r) =>
        r.type === 'stat' && (r.stat === 'random' || r.stat === 'lastTrained')
          ? low(r) * (r.count ?? 1)
          : 0,
      );
    const stats = (o: Option) =>
      anyStat(o) +
      (gaps
        ? gaps.reduce((n, g) => n + Math.min(g.gap, statGain(o, g.stat)), 0)
        : STAT_KEYS.reduce((n, stat) => n + statGain(o, stat), 0));
    const learned = learnedSkills(i.state, i.tiers);
    const cheaper = (r: EventReward) => {
      if (r.type !== 'skillHint' || !r.skillId) return false;
      const lv = i.state.hints[r.skillId]?.hintLv ?? 0;
      const grade = i.gradeOf(r.skillId);
      const wanted = factorRun
        ? !i.excluded?.has(r.skillId)
        : grade === 'required' || grade === 'core';
      return wanted && lv > 0 && lv < 5 && !learned.has(r.skillId);
    };
    const good = (r: EventReward) => r.type === 'status' && r.gain && !BAD_STATUSES.has(r.nameKo);
    const gives = (o: Option, of: (r: EventReward) => boolean) => o.results.some((x) => x.some(of));
    const lacks = (of: (r: EventReward) => boolean) =>
      !gives(pick, of) && all.some((o) => gives(o, of));
    const more = !factorRun && all.some((o) => stats(o) - stats(pick) >= CLEAR_STAT);
    if (more || costsMore(pick, all) || lacks(cheaper) || lacks(good)) return null;
  }
  return { best, reason: (o) => ({ kind: 'skillPt', gain: points(o), short: !!ptGap }) };
};
