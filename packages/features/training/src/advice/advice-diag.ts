/**
 * 추천의 진단 한 줄(설정 '인식 진단'을 켰을 때만). 숫자와 id만 적는다: 이유의 글, 레이스·스킬·기믹의 이름은 넣지 않는다.
 * - `UmaCapture advice turn=61 pick=wit:friendship,fail=4 alt=rest:energy more=power`
 * - `UmaCapture advice event=s30001-af8941e6 choice=2 why=hint`, 권하지 않으면 `choice=n why=unread:energy`
 * - `UmaCapture advice settings on=1 off=race,events races=312`: [추천 보기]를 켰는지, 꺼 둔 종류, 읽은 레이스 자료의 수(D502)
 * - `UmaCapture onscreen outline=menu:3 pick=power`, `UmaCapture onscreen line=nospot pick=rest`(T26: 게임 화면 위에 보인 것)
 * 추천 하나는 `행동:규칙[,값…]`이고 없으면 `n`이다. 순수 계산
 */
import type { Race } from '@uma/schema/data';
import { findRace, type ChoiceOutcome, type NoChoice } from '@uma/domain/training';
import {
  FACTOR_POINTS,
  TRAINING_POINTS,
  type AdviceGroup,
  type TrainingFacts,
  type TrainingPoint,
  type TurnChoice,
  type TurnPlan,
} from '@uma/domain/training-advice';

type Training = Extract<TurnChoice, { kind: 'training' }>;

/** 이 점이 훈련을 고른 이유가 되는지 */
const REASONS: Record<Exclude<TrainingPoint, 'fail'>, (f: TrainingFacts) => boolean> = {
  plan: (f) => f.plan != null,
  friendship: (f) => f.friendship,
  bond: (f) => f.bond > 0,
  hint: (f) => !!f.hint,
  fill: (f) => !!f.fill,
  skillPt: (f) => f.needPt != null,
};

/** 훈련을 고른 규칙: 견주는 순서에서 처음 걸린 것. 대안이면 추천보다 나은 점과 못한 점 */
function trainingWhy({ facts, versus, gimmick, over }: Training, factor: boolean): string {
  if (over) return 'gain';
  if (versus) return `${versus.better}<${versus.worse}`;
  const first = (factor ? FACTOR_POINTS : TRAINING_POINTS).find(
    (p) => p !== 'fail' && REASONS[p](facts),
  );
  return first ?? (gimmick ? 'gimmick' : 'n');
}

/** 자료에 있는 레이스의 id. 직접 적은 이름일 수 있어 숫자가 아니면 적지 않는다 */
const raceId = (id: string | undefined) => (id && /^\d+$/.test(id) ? id : 'n');

function choice(
  c: TurnChoice | null,
  turn: number,
  races: readonly Race[],
  factor: boolean,
): string {
  if (!c) return 'n';
  const own = (): (string | null)[] => {
    switch (c.kind) {
      case 'training':
        return [
          `${c.facts.stat}:${trainingWhy(c, factor)}`,
          `fail=${c.facts.failRate ?? 'n'}`,
          c.best ? 'best=1' : null,
        ];
      case 'press':
        return [`press.${c.stats.join('+')}:${c.why}`];
      case 'race':
        return c.why === 'entry'
          ? [
              `race.${raceId(c.raceId)}:entry`,
              c.fansShort ? `short=${c.fansShort}` : null,
              c.inRow ? `row=${c.inRow}` : null,
            ]
          : [
              `race.${raceId(findRace(races, c.names[0] ?? '', turn)?.id)}:${c.why}`,
              c.needs?.[0] ? `need=${c.needs[0]}` : null,
              c.last ? 'last=1' : null,
              c.inRow ? `row=${c.inRow}` : null,
            ];
      default:
        return [`${c.kind}:${c.why}`];
    }
  };
  return [...own(), c.gimmick ? 'gimmick=1' : null, c.ticket ? 'ticket=1' : null]
    .filter((x) => x)
    .join(',');
}

export function planDiag(
  { pick, alt, factorRun }: Pick<TurnPlan, 'pick' | 'alt' | 'factorRun'>,
  turn: number | null,
  races: readonly Race[],
): string {
  const text = (c: TurnChoice | null) => choice(c, turn ?? 0, races, !!factorRun);
  const more = pick?.more ? ` more=${pick.more}` : '';
  return `UmaCapture advice turn=${turn ?? 'n'} pick=${text(pick)} alt=${text(alt)}${more}`;
}

/** 추천의 설정과 자료. 꺼 둔 종류에는 앱이 아는 이름(영문)만 있다 */
export const settingsDiag = (x: {
  on: boolean;
  off: ReadonlySet<AdviceGroup>;
  races: number;
}): string =>
  `UmaCapture advice settings on=${x.on ? 1 : 0} off=${[...x.off].join(',') || 'n'} races=${x.races}`;

/** 선택지의 번호는 1부터(화면 위에서부터) */
export const choiceDiag = (eventId: string, { pick, none }: ChoiceOutcome): string =>
  `UmaCapture advice event=${eventId} ${
    pick
      ? `choice=${pick.choiceIndex + 1} why=${pick.reason.kind}`
      : `choice=n why=${noneWhy(none)}`
  }`;

function noneWhy(n: NoChoice): string {
  switch (n.why) {
    case 'unread':
      return `unread:${n.what}`;
    case 'harm':
      return `harm:${n.of}`;
    case 'trade':
      return `trade:${n.of}<${n.lose}`;
    default:
      return n.why;
  }
}

/** 게임 화면 위에 실제로 보인 것. 한 줄이면 테두리가 없는 까닭: nospot = 자리가 없음, failed = 그리지 못함 */
export const onScreenDiag = (
  on: { outline: string; id: string } | { line: 'nospot' | 'failed'; id: string } | null,
): string =>
  `UmaCapture onscreen ${!on ? 'none' : `${'outline' in on ? `outline=${on.outline}` : `line=${on.line}`} pick=${on.id}`}`;
