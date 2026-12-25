/**
 * 서포트 카드 한 장으로 챙길 수 있는 스킬 묶음(DECK-14).
 * 힌트로 주는 스킬은 언제나 함께 얻을 수 있다. 이벤트로만 주는 스킬은 선택지에 달려 있어,
 * 한 이벤트의 서로 다른 선택지에 있으면 함께 얻을 수 없고(선택지 충돌), 연속 이벤트는 앞 단계에서
 * 끊는 선택지를 고르면 뒤 단계의 스킬을 못 얻는다. 앞 단계의 선택이 조건인 갈래도 그 선택과 함께만 얻는다. 한 선택지의 결과가 갈리면 결과마다 따로 본다. 확률이라 "얻을 수 있음"이지 획득 보장이 아니다.
 */
import type { EventChoice, TrainingEvent } from '@uma/schema/data';
import {
  chainOrder,
  chainStep,
  choiceResults,
  circledNumber,
  endsChain,
} from '../event-chain/index.ts';

export interface EventSkill {
  skillId: string;
  /** 결과마다 다르면 가장 낮은 값. 자료에 없으면 null */
  hintLv: number | null;
  /** 결과가 갈려 이 스킬이 안 나올 수도 있음 */
  conditional: boolean;
  /** 이 스킬이 나오는 분기 이름("성공 시" 등). 이름 없는 갈림("또는")이거나 확실하면 null */
  when: string | null;
}

/** 이벤트에서 고를 선택지 */
export interface EventPick {
  eventId: string;
  eventName: string;
  /** 연속 이벤트 단계. 단계가 없으면 null(연속 이벤트로 가는 관문도 null) */
  step: number | null;
  choiceIndex: number;
  /** 선택지 문구. 선택지가 없는 이벤트면 null */
  label: string | null;
  /** choice = 사용자가 고름, none = 자동, condition = 조건에 따라 정해짐(문구가 조건) */
  kind: EventChoice['kind'];
  /** 챙길 스킬. 빈 목록이면 뒤 단계를 위해 고르는 선택지(연속 이벤트를 잇거나 뒤 갈래의 조건) */
  skills: readonly EventSkill[];
  /** 이 선택지를 골라도 결과에 따라 연속 이벤트가 끊길 수 있음 */
  mayEndChain: boolean;
}

/** 카드 한 장으로 함께 챙길 수 있는 스킬 묶음. 다른 묶음에 완전히 포함되는 것은 없다 */
export interface CardOption {
  skills: readonly string[];
  /** 순서대로: 연속 이벤트(단계 순) → 나머지 */
  picks: readonly EventPick[];
  /** 이벤트로 주지만 선택지 자료가 없는 스킬(선택지 미확인) */
  unconfirmed: readonly string[];
}

export interface EventCard {
  hintSkills: readonly string[];
  eventSkills: readonly string[];
}

const lower = (a: number | null, b: number | null) =>
  a === null || b === null ? (a ?? b) : Math.min(a, b);

/** 앞 단계에서 이 선택지를 골라야 나온다 */
interface Premise {
  step: number;
  choiceIndex: number;
}

/** "「① 이벤트 이름」이벤트에서 N번째 선택지 선택" */
function premiseOf(e: TrainingEvent, c: EventChoice): Premise | null {
  for (const text of [...(e.condition ?? []), c.label ?? '']) {
    const m = /^「([①-⑨]).*」\s*이벤트에서 (\d+)번째 선택지 선택$/.exec(text);
    if (m) return { step: circledNumber(m[1]!)!, choiceIndex: Number(m[2]) - 1 };
  }
  return null;
}

interface Branch {
  pick: EventPick;
  premise: Premise | null;
  /** 이 결과가 나오면 연속 이벤트가 끊긴다 */
  ends: boolean;
}

/** 이벤트의 선택지 × 결과. `chained`면 연속 이벤트를 끊는지도 본다 */
function branchesOf(
  event: TrainingEvent,
  step: number | null,
  chained: boolean,
  wanted: ReadonlySet<string>,
): Branch[] {
  return event.choices.flatMap((c) => {
    const { results, extras } = choiceResults(c);
    const levelsOf = (o: (typeof results)[number]) => {
      const lv = new Map<string, number | null>();
      for (const r of o.rewards)
        if (r.type === 'skillHint' && r.skillId !== null && wanted.has(r.skillId))
          lv.set(r.skillId, lower(lv.get(r.skillId) ?? null, r.hintLv));
      return lv;
    };
    const levels = results.map(levelsOf);
    // 조건이 맞으면 더해 받는 스킬
    const added = extras.flatMap((o) =>
      [...levelsOf(o)].map(([id, lv]) => ({ id, lv, when: o.when })),
    );
    return results.map((o, i): Branch => {
      const ends = chained && endsChain(o);
      return {
        ends,
        premise: premiseOf(event, c),
        pick: {
          eventId: event.id,
          eventName: event.nameKo,
          step,
          choiceIndex: c.index,
          label: c.label,
          // 하나뿐인 선택지에 문구가 있으면 고르는 것이 아니라 발생 조건이다
          kind: c.kind === 'choice' && event.choices.length === 1 ? 'condition' : c.kind,
          mayEndChain: !ends && chained && [...results, ...extras].some(endsChain),
          skills: [
            ...[...levels[i]!].map(([skillId, hintLv]): EventSkill => {
              const conditional = levels.some((lv) => !lv.has(skillId));
              return {
                skillId,
                hintLv: conditional
                  ? hintLv
                  : levels.reduce((n, lv) => lower(n, lv.get(skillId)!), hintLv),
                conditional,
                when: conditional && o.when !== '또는' ? o.when : null,
              };
            }),
            ...added
              .filter(
                (x, k) => !levels[i]!.has(x.id) && added.findIndex((y) => y.id === x.id) === k,
              )
              .map((x) => ({ skillId: x.id, hintLv: x.lv, conditional: true, when: x.when })),
          ],
        },
      };
    });
  });
}

/** 이벤트를 차례로 고르는 중의 상태 */
interface Path {
  skills: ReadonlySet<string>;
  picks: readonly EventPick[];
  /** 연속 이벤트가 아직 이어지는지 */
  alive: boolean;
  /** 결과에 달린 스킬과 끊길 수 있는 단계의 수. 같은 스킬이면 적은 쪽을 고른다 */
  risk: number;
}

const START: Path = { skills: new Set(), picks: [], alive: true, risk: 0 };

const chosenAt = (p: Path, step: number) => p.picks.find((x) => x.step === step)?.choiceIndex;

/** 앞에서 고른 선택지와 맞는 갈래인지. 전제 단계가 자료에 없으면(`steps`) 막지 않는다 */
const isOpen = (path: Path, { premise }: Branch, steps: ReadonlySet<number | null>) =>
  !premise || !steps.has(premise.step) || chosenAt(path, premise.step) === premise.choiceIndex;

function take(path: Path, { pick, ends }: Branch): Path {
  return {
    skills: new Set([...path.skills, ...pick.skills.map((s) => s.skillId)]),
    picks: [...path.picks, pick],
    alive: !ends,
    risk: path.risk + Number(pick.mayEndChain) + pick.skills.filter((s) => s.conditional).length,
  };
}

/** 다른 것에 완전히 포함되는 상태를 뺀다. `deciding`(뒤 갈래를 정하는 단계)의 선택이 다르면 둘 다 남긴다 */
function maximal(paths: readonly Path[], deciding: readonly number[] = []): Path[] {
  const covers = (a: Path, b: Path) =>
    (a.alive || !b.alive) &&
    [...b.skills].every((id) => a.skills.has(id)) &&
    deciding.every((step) => chosenAt(a, step) === chosenAt(b, step));
  const beats = (a: Path, b: Path) => covers(a, b) && (!covers(b, a) || a.risk <= b.risk);
  const kept: Path[] = [];
  for (const p of paths) {
    if (kept.some((k) => beats(k, p))) continue;
    kept.splice(0, kept.length, ...kept.filter((k) => !beats(p, k)), p);
  }
  return kept;
}

/** 마지막으로 스킬을 얻은 단계까지, 고르기에 따라 끊기거나 뒤 갈래의 조건인 단계만 남긴다 */
function trimChain(
  picks: readonly EventPick[],
  breakable: ReadonlySet<string>,
  premises: ReadonlyMap<string, readonly Premise[]>,
): EventPick[] {
  const last = picks.findLastIndex((p) => p.skills.length > 0);
  const needed = new Set<number>();
  return picks
    .slice(0, last + 1)
    .reverse()
    .filter((p) => {
      const keep =
        p.skills.length > 0 || breakable.has(p.eventId) || (p.step !== null && needed.has(p.step));
      if (keep) for (const { step } of premises.get(p.eventId) ?? []) needed.add(step);
      return keep;
    })
    .reverse()
    .map((p, i, list) => (i === list.length - 1 ? { ...p, mayEndChain: false } : p));
}

/**
 * 카드 한 장으로 함께 챙길 수 있는 스킬 묶음들. 원하는 스킬이 없으면 빈 목록.
 * `events`가 없으면(자료 없음) 이벤트 스킬을 모두 "선택지 미확인"으로 둔다.
 * `decided`(이벤트 id → 선택지)에 있는 이벤트는 그 선택지만 본다(자료에 없는 선택지면 무시).
 */
export function cardOptions(
  card: EventCard,
  events: readonly TrainingEvent[] | null | undefined,
  wanted: ReadonlySet<string>,
  decided?: ReadonlyMap<string, number>,
): CardOption[] {
  const hints = new Set(card.hintSkills.filter((id) => wanted.has(id)));
  // 힌트로도 주는 스킬은 선택지에 매이지 않는다
  const eventOnly = new Set(card.eventSkills.filter((id) => wanted.has(id) && !hints.has(id)));
  if (hints.size + eventOnly.size === 0) return [];

  const list = (events ?? [])
    .filter((e) => e.choices.length > 0)
    .map((event) => ({ event, step: chainStep(event), order: chainOrder(event) }));
  const breakable = new Set(
    list
      .filter(({ event }) => event.choices.some((c) => c.outcomes.some(endsChain)))
      .map(({ event }) => event.id),
  );
  const chain = list
    .flatMap((e) => (e.order === null ? [] : [{ ...e, order: e.order }]))
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));

  const premises = new Map(
    chain.map(({ event }) => [event.id, event.choices.flatMap((c) => premiseOf(event, c) ?? [])]),
  );
  const deciding = [...new Set([...premises.values()].flat().map((p) => p.step))];
  const steps = new Set(chain.map(({ step }) => step));

  const branchesFor = (event: TrainingEvent, step: number | null, chained: boolean) => {
    const all = branchesOf(event, step, chained, eventOnly);
    const picked = all.filter((b) => b.pick.choiceIndex === decided?.get(event.id));
    return picked.length ? picked : all;
  };

  let paths = [START];
  for (const { event, step } of chain) {
    const branches = branchesFor(event, step, true);
    const next = (p: Path) => {
      const open = p.alive ? branches.filter((b) => isOpen(p, b, steps)) : [];
      return open.length ? open.map((b) => take(p, b)) : [p];
    };
    paths = maximal(paths.flatMap(next), deciding);
  }
  // 나머지 이벤트는 연속 이벤트가 끊겨도 나온다
  paths = maximal(
    paths.map((p) => ({ ...p, picks: trimChain(p.picks, breakable, premises), alive: true })),
  );
  for (const { event, step } of list.filter((e) => e.order === null)) {
    const branches = branchesFor(event, step, false).filter((b) => b.pick.skills.length);
    if (branches.length) paths = maximal(paths.flatMap((p) => branches.map((b) => take(p, b))));
  }

  const known = new Set(
    list.flatMap(({ event }) =>
      branchesOf(event, null, false, eventOnly).flatMap((b) => b.pick.skills.map((s) => s.skillId)),
    ),
  );
  const unconfirmed = [...eventOnly].filter((id) => !known.has(id));
  return paths.map((p) => ({
    skills: [...hints, ...p.skills, ...unconfirmed],
    picks: p.picks,
    unconfirmed,
  }));
}

/**
 * 저장해 둔 선택지(`cardOptions`의 `picks`에서 남긴 것)를 다시 화면용으로 푼다. 순서는 그대로다.
 * 지금 자료와 맞지 않는 것(이벤트·선택지·스킬이 없음)은 뺀다.
 */
export function plannedPicks(
  events: readonly TrainingEvent[],
  choices: readonly { eventId: string; choiceIndex: number; skillIds: readonly string[] }[],
): EventPick[] {
  const found = choices.flatMap(({ eventId, choiceIndex, skillIds }) => {
    const event = events.find((e) => e.id === eventId);
    if (!event) return [];
    const chained = chainOrder(event) !== null;
    const fits = branchesOf(event, chainStep(event), chained, new Set(skillIds)).filter(
      ({ pick }) => pick.choiceIndex === choiceIndex && pick.skills.length === skillIds.length,
    );
    const branch = fits.find((b) => !b.ends) ?? fits[0];
    return branch ? [{ pick: branch.pick, chained }] : [];
  });
  // 연속 이벤트의 마지막 단계는 끊겨도 잃을 것이 없다
  const last = found.findLastIndex((f) => f.chained);
  return found.map(({ pick }, i) => (i === last ? { ...pick, mayEndChain: false } : pick));
}
