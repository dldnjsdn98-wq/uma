/**
 * 계승 인자 선택(TRN-16)의 추천. 두 후보는 인식(T03)이 `inheritOffers`에 넣는다: 화면이 사라지면 null로 비운다.
 * 후보의 힌트는 받은 것이 아니므로 기록에 적지 않는다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { targetAptitudeKeys } from '@uma/domain/goal';
import { latestTurn, resolveScenario } from '@uma/domain/training';
import { compareOffers, shortfalls, type InheritOffers } from '@uma/domain/training-advice';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { activeGuideTargets } from '@uma/feature-guides/selectors';
import { adviceChoosable } from '../advice/advice-state.ts';
import { scenarios, tiers } from '../data.ts';
import { stalled } from '../frame-watch.ts';
import { m } from '../messages.ts';
import { excludedKin, factorRun } from '../missing-state.ts';
import { gradeOf } from '../model.ts';
import { activeId, live, paused, settings, state } from '../state.ts';
import { INHERIT_READY } from './ready.ts';
import { inheritView, type InheritView } from './view.ts';

export const inheritReady = INHERIT_READY;

export const umaPlan = computed(() => inheritReady && settings.value.value.umaPlan === true);
export const setUmaPlan = (on: boolean): Promise<void> =>
  settings.update((s) => ({ ...s, umaPlan: on })).catch(() => undefined);

/** 지금 화면의 두 후보. 선택 화면이 아니면 null */
export const inheritOffers = signal<InheritOffers | null>(null);
// 다른 육성이나 다른 연결에서 읽은 후보는 지금 것이 아니다
effect(() => {
  void activeId.value;
  void live.value;
  untracked(() => (inheritOffers.value = null));
});

export const inheritNow = computed<InheritView | null>(() => {
  const offers = inheritOffers.value;
  if (!offers || !umaPlan.value || !adviceChoosable.value || !activeId.value) return null;
  if (!live.value || paused.value || stalled.value) return null;
  const s = state.value;
  const index = tiers.value;
  // 스킬 자료가 없으면 불리한 스킬과 이미 배운 단계를 가리지 못한다
  if (s.ended || !index) return null;
  const profile = activeGoalProfile.value;
  const factor = factorRun.value;
  const advice = compareOffers(
    {
      state: s,
      tiers: index,
      aims: profile
        ? Object.values(
            targetAptitudeKeys({
              ground: profile.race.ground,
              distance: profile.race.distance,
              pace: profile.goal.pace,
            }),
          )
        : null,
      gradeOf: (id) => gradeOf(profile, id),
      guided: (id) => {
        const at = profile?.index[id];
        return at != null && profile!.skills[at]?.guideRank != null;
      },
      gaps: shortfalls({
        scenarioId: resolveScenario(s.deck.scenario, scenarios.value)?.id ?? null,
        turn: latestTurn(s),
        targetStats: activeGuideTargets.value?.stats ?? null,
        runnerCardId: profile?.goal.runnerCardId ?? null,
        trainee: s.deck.trainee,
        factorRun: factor,
      }),
      factorRun: factor,
      excluded: excludedKin.value,
    },
    offers,
  );
  return inheritView(advice, {
    nameOf: (id) => index.byId(id)?.name ?? m.inherit.unknownSkill,
    factorRun: factor,
  });
});
