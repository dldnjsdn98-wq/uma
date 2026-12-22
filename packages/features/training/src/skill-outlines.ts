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

/** 실패한 뒤 다시 보내는 간격(ms). 권한이 없으면 계속 실패하므로 몇 번만 한다 */
const RETRY_MS = [500, 1000, 2000, 4000];

/** 테두리가 바뀔 때마다 보낸다(앱 시작 때 한 번 연결). 안드로이드가 아니면 아무 일도 하지 않는다 */
export function wireSkillOutlines(): (() => void) | undefined {
  const { kind, overlay } = getPlatform();
  if (kind !== 'android' || !overlay) return undefined;
  let last = '[]';
  let timer: ReturnType<typeof setTimeout> | undefined;
  /**
   * 바뀐 목록을 보낸다. 실패하면 간격을 늘려 다시 보낸다: 화면이 멈춰 있으면 다음 갱신이 오지 않고, 지우기에 실패하면
   * 옛 테두리가 남는다. 그 사이 새 목록이 오면 그것으로 바꾼다
   */
  const send = (list: readonly OverlayOutline[]) => {
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    clearTimeout(timer);
    const attempt = (n: number) =>
      void overlay.setOutlines(list).then((ok) => {
        if (ok || last !== key || n >= RETRY_MS.length) return;
        timer = setTimeout(() => attempt(n + 1), RETRY_MS[n]);
      });
    attempt(0);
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
