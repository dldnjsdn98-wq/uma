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
import { skills, tiers } from './data.ts';
import { m } from './messages.ts';
import { gradeOf } from './model.ts';
import { otherRunner } from './skill-owner.ts';
import { skillReads, skillRows, watchRows } from './skill-rows.ts';
import { ended, live, paused, screenKind, state } from './state.ts';

/** 지금 그릴 테두리. 스킬 화면이 아니거나, 멈췄거나, 인식이 끝났거나, 설정에서 껐거나, 목록이 움직이거나, 목표가 없으면 빈 목록 */
export const outlines = computed<OverlayOutline[]>(() => {
  const profile = activeGoalProfile.value;
  const shown = skillRows.value;
  if (!live.value || ended.value || paused.value || screenKind.value !== 'training-skills')
    return [];
  // 이 기록의 목표는 다른 우마무스메에게 맞지 않는다(D375)
  if (otherRunner.value) return [];
  if (!appSettings.value.skillOutlines || !profile || !shown || shown.moving) return [];
  const { acquired, ended: over } = state.value;
  // 끝낸 육성의 획득 표시로는 그리지 않는다(다음 육성을 기다리는 중)
  if (over) return [];
  return skillOutlines(shown.rows, {
    skills: skills.value,
    gradeOf: (id) => gradeOf(profile, id),
    acquired: (id) => !!acquired[id]?.acquired,
    tiers: tiers.value,
    readOf: (key) => skillReads.value.get(key),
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
  /** 보낸 횟수. 앞서 보낸 것의 늦은 실패가 다시 보내기를 겹쳐 걸지 않게 한다 */
  let sends = 0;
  /**
   * 바뀐 목록을 보낸다. 실패하면 간격을 늘려 다시 보낸다: 화면이 멈춰 있으면 다음 갱신이 오지 않고, 지우기에 실패하면
   * 옛 테두리가 남는다. 그 사이 새 목록이 오면 그것으로 바꾼다
   */
  const send = (list: readonly OverlayOutline[]) => {
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    clearTimeout(timer);
    const mine = ++sends;
    const attempt = (n: number) =>
      void overlay.setOutlines(list).then((ok) => {
        if (ok || sends !== mine || n >= RETRY_MS.length) return;
        timer = setTimeout(() => attempt(n + 1), RETRY_MS[n]);
      });
    attempt(0);
  };
  const stop = effect(() => {
    watchRows(appSettings.value.skillOutlines);
    send(outlines.value);
  });
  // 네이티브가 스스로 지운 테두리(가려짐·회전)를 다시 그릴 수 있게 됨: 목록이 그대로여도 다시 보낸다(D67).
  // 그릴 것이 없으면 두고, 실패한 지우기를 다시 보내는 중이면 그대로 이어 간다
  const offLost = overlay.onOutlinesLost(() => {
    const list = outlines.value;
    if (!list.length) return;
    last = '';
    send(list);
  });
  return () => {
    offLost();
    stop();
    watchRows(false);
    send([]);
  };
}
