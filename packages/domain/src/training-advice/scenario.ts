/**
 * 시나리오마다 다른 규칙과 훈련 메뉴의 값(TRN-13 3·4단계). 시나리오 하나 = `scenarios/`의 파일 하나이고 여기에 이어 준다.
 * 원문을 직접 읽어 확인한 것만 둔다(지시서 T21 결정 기록)
 */
import type { StatName } from '../training/index.ts';
import { aoharu } from './scenarios/aoharu.ts';
import { climax } from './scenarios/climax.ts';
import { daihoshoku } from './scenarios/daihoshoku.ts';
import { grandLive } from './scenarios/grand-live.ts';
import { grandMasters } from './scenarios/grand-masters.ts';
import {
  island,
  islandDeadline,
  islandWastes,
  islandPlan,
  islandBuilds,
  islandRaceWastes,
  islandReady,
  islandSave,
  islandSpecial,
  islandTucker,
  islandWaits,
  type IslandPlan,
  type RankedSpecial,
} from './scenarios/island.ts';
import { larc } from './scenarios/larc.ts';
import { legends } from './scenarios/legends.ts';
import { mecha } from './scenarios/mecha.ts';
import { uaf } from './scenarios/uaf.ts';
import { ura } from './scenarios/ura.ts';
import type { AdviceInput, ScenarioStyle, TrainingMenuRead } from './types.ts';

const STYLES: ReadonlyMap<string | null, ScenarioStyle> = new Map([
  ['ura', ura],
  ['aoharu', aoharu],
  ['climax', climax],
  ['grand-live', grandLive],
  ['grand-masters', grandMasters],
  ['larc', larc],
  ['uaf', uaf],
  ['daihoshoku', daihoshoku],
  ['mecha', mecha],
  ['legends', legends],
  ['mujinto', island],
]);
/** 규칙이 있는 시나리오 */
export const STYLED_SCENARIOS = [...STYLES.keys()] as string[];

/** 이 시나리오가 공통 순서에서 바꾸는 것. 모르는 시나리오와 새 시나리오는 null(공통 순서) */
export const styleOf = (scenarioId: string | null) => STYLES.get(scenarioId) ?? null;

/** 화면에서 읽은 시나리오 값 */
export type ScenarioPlan = IslandPlan;

/** @param turn 주면 메인에서 읽은 달성과 평가회 턴을 함께 본다 */
export const scenarioPlan = (
  menus: readonly TrainingMenuRead[],
  turn?: Parameters<typeof islandPlan>[1],
): ScenarioPlan | null => islandPlan(menus, turn);

/** 시나리오에만 있는 행동. friends = 눌러 본 훈련의 가장 많은 우정 서포트(우정을 껐으면 null) */
export const scenarioSpecial = (i: AdviceInput, friends: number | null) =>
  islandSpecial(i, friends);

/** 우정을 쌓을 이 훈련을 하고 시나리오에만 있는 행동은 다음 턴에 할 만함 */
export const scenarioWaits = (i: AdviceInput, special: RankedSpecial, stat: StatName) =>
  islandWaits(i, special, stat);

/** 시나리오에만 있는 행동이 우정을 올리는 것도 이유가 됨 */
export const scenarioBuilds = (i: AdviceInput) => islandBuilds(i);

/** 시나리오에만 있는 행동을 지금 할 수 있음 */
export const specialReady = (i: AdviceInput) => islandReady(i);

/** 이 훈련을 하면 시나리오에만 있는 행동의 기회가 버려짐. race = 다음 턴의 목표 레이스로 버려짐. 아니면 null */
export const scenarioWastes = (i: AdviceInput, stat: StatName) => islandWastes(i, stat);

/** 레이스에 나가면 시나리오에만 있는 행동의 기회가 버려짐. 뜻은 `TurnChoice.ticket` */
export const scenarioRaceWastes = (i: AdviceInput) => islandRaceWastes(i);

/** 시나리오에만 있는 행동을 미루고 기다릴 만함 */
export const scenarioSave = (i: AdviceInput) => islandSave(i);

/** 시나리오의 외출에서 고를 것 */
export const scenarioOuting = (i: AdviceInput) => islandTucker(i);

/** 시나리오 마감까지 여유가 없음 */
export const scenarioDeadline = (i: AdviceInput) => islandDeadline(i);
