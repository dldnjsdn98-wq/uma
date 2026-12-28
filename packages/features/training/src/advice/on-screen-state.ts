/**
 * 게임 화면 위에 보일 추천(T26). 버블 카드와 같은 값(`adviceNow`, 이벤트의 맨 앞 선택지)에서 만들어 둘이 늘 같다.
 * 그리는 것은 `screen-marks.ts`가 한다
 */
import { computed } from '@preact/signals';
import { choiceLabels, choiceOnScreen, STAT_KEYS } from '@uma/domain/training';
import { deckEvents } from '../data.ts';
import { reading, stalled } from '../frame-watch.ts';
import { m } from '../messages.ts';
import { frontChoice } from '../overlay-model.ts';
import { choiceNow, eventOnScreen } from '../overlay-state.ts';
import { activeId, live, paused, settings, state } from '../state.ts';
import { adviceNow, adviceOn, planNow } from './advice-state.ts';
import { cutName, placeAdvice, type OnScreen, type ShownAdvice } from './on-screen.ts';
import { eventSince, picked, spots } from './spots.ts';

/** 설정 '게임 화면 위에 표시'. 옛 저장값에는 칸이 없다: 켬 */
export const onScreenOn = computed(() => settings.value.value.adviceOnScreen !== false);
export const setOnScreenOn = (on: boolean): Promise<void> =>
  settings.update((s) => ({ ...s, adviceOnScreen: on })).catch(() => undefined);

/** 이벤트에서 버블이 맨 앞에 표시하는 선택지: 덱에서 정한 것, 없으면 추천 */
const shownChoice = (): ShownAdvice | null => {
  const s = state.value;
  // 새 이벤트의 글자를 읽기 전에는 기록에 앞 이벤트가 남아 있다
  const here = spots.value?.key === s.current?.key;
  if (!s.current || (s.current.at < eventSince.value && !here)) return null;
  const front = frontChoice(s, deckEvents.value?.index ?? null, choiceNow.value);
  if (!front) return null;
  const { event, at, planned } = front;
  const label = planned ? m.planned.mark : m.choice.mark;
  const read = choiceOnScreen(event, s.current, at);
  return {
    label,
    name: cutName(
      choiceLabels(event, s.current)[at] ?? m.helper.choice(event.event.choices[at]!.index),
    ),
    id: planned ? 'planned' : 'choice',
    target: read == null ? null : { screen: 'event', at: read, key: s.current.key },
  };
};

const shownPick = (): ShownAdvice | null => {
  const card = adviceNow.value.find((a) => a.role === 'pick');
  const pick = planNow.value?.pick;
  if (!card || !pick) return null;
  return {
    label: m.advice.pick,
    name:
      pick.kind === 'press' && pick.stats.length > 1
        ? // 큰 글자에서는 뒤가 잘린다: 그 훈련을 하라는 말로 읽히지 않게 앞에 둔다
          m.onScreen.press(pick.stats.map((s) => m.stats[STAT_KEYS.indexOf(s)]!))
        : // 한 줄은 '추천: '으로 시작하므로 제목의 ': '는 뺀다(`레이스: 이름`)
          card.title.replace(': ', ' '),
    id: pick.kind === 'training' ? pick.facts.stat : pick.kind,
    target:
      pick.kind === 'training' ? { screen: 'menu', at: STAT_KEYS.indexOf(pick.facts.stat) } : null,
  };
};

export const onScreenNow = computed<OnScreen>(() => {
  const on =
    onScreenOn.value &&
    adviceOn.value &&
    !!activeId.value &&
    !!live.value &&
    !paused.value &&
    !stalled.value &&
    // 스스로 떠 있는 표시라 버블보다 좁다: 레이스나 이야기 장면에서 방금 한 행동을 계속 권하지 않는다
    !!reading.value &&
    !picked.value &&
    !state.value.ended;
  const shown = !on ? null : eventOnScreen.value ? shownChoice() : shownPick();
  return placeAdvice(shown, spots.value);
});
