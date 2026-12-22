/**
 * 스킬 습득 화면의 목표 스킬 테두리(TRN-12, 안드로이드). 그릴 줄을 골라 `platform.overlay.setOutlines`로 넘긴다.
 * 화면에 표시만 하고 게임을 누르지 않는다. 좌표와 등급만 넘기고 화면 그림은 다루지 않는다.
 */
import { computed, effect } from '@preact/signals';
import { skillOutlines } from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { appSettings } from '@uma/feature-shell/selectors';
import type { OverlayOutline } from '@uma/platform';
import { getPlatform } from '@uma/runtime';
import { skills } from './data.ts';
import { m } from './messages.ts';
import { gradeOf } from './model.ts';
import { skillRows, watchRows } from './skill-rows.ts';
import { ended, live, paused, screenKind, state } from './state.ts';

/** 지금 그릴 테두리. 스킬 화면이 아니거나, 멈췄거나, 인식이 끝났거나, 설정에서 껐거나, 목록이 움직이거나, 목표가 없으면 빈 목록 */
export const outlines = computed<OverlayOutline[]>(() => {
  const profile = activeGoalProfile.value;
  const shown = skillRows.value;
  if (!live.value || ended.value || paused.value || screenKind.value !== 'training-skills')
    return [];
  if (!appSettings.value.skillOutlines || !profile || !shown || shown.moving) return [];
  const { acquired } = state.value;
  return skillOutlines(shown.rows, {
    skills: skills.value,
    gradeOf: (id) => gradeOf(profile, id),
    acquired: (id) => !!acquired[id]?.acquired,
  }).map(({ rect: [x, y, w, h], tone }) => ({
    rect: { x, y, w, h },
    tone,
    label: m.outline[tone],
  }));
});

/** 테두리가 바뀔 때마다 보낸다(앱 시작 때 한 번 연결). 안드로이드가 아니면 아무 일도 하지 않는다 */
export function wireSkillOutlines(): (() => void) | undefined {
  const { kind, overlay } = getPlatform();
  if (kind !== 'android' || !overlay) return undefined;
  let last = '[]';
  /** 화면에 테두리가 남아 있을 수 있음 */
  let shown = false;
  const send = (list: readonly OverlayOutline[], retry = true) => {
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    void overlay.setOutlines(list).then((ok) => {
      if (ok) shown = list.length > 0;
      if (ok || last !== key) return;
      // 실패: 다음 갱신 때 다시 보낸다. 지우기에 실패했으면 옛 테두리가 남으므로 한 번은 바로 다시 지운다
      last = '';
      if (!list.length && shown && retry) setTimeout(() => last === '' && send(list, false), 500);
    });
  };
  const stop = effect(() => {
    watchRows(appSettings.value.skillOutlines);
    send(outlines.value);
  });
  return () => {
    stop();
    watchRows(false);
    send([]);
  };
}
