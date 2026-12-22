/**
 * 스킬 습득 화면의 목표 스킬 테두리(TRN-12, 안드로이드). 그릴 줄을 골라 `platform.overlay.setOutlines`로 넘긴다.
 * 화면에 표시만 하고 게임을 누르지 않는다. 좌표와 등급만 넘기고 화면 그림은 다루지 않는다.
 */
import { computed, effect } from '@preact/signals';
import { skillOutlines } from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import type { PlatformOverlay } from '@uma/platform';
import { getPlatform } from '@uma/runtime';
import { skills } from './data.ts';
import { m } from './messages.ts';
import { gradeOf } from './model.ts';
import { skillRows } from './skill-rows.ts';
import { live, paused, screenKind, state } from './state.ts';

/** K5(#227)의 `OverlayOutline`과 같은 모양. 병합되면 그 타입으로 바꾼다 */
interface Outline {
  rect: { x: number; y: number; w: number; h: number };
  tone: 'required' | 'target';
  label: string;
}
type WithOutlines = PlatformOverlay & {
  setOutlines?: (outlines: readonly Outline[]) => Promise<boolean>;
};

/** 지금 그릴 테두리. 스킬 화면이 아니거나, 멈췄거나, 목록이 움직이거나, 목표가 없으면 빈 목록 */
export const outlines = computed<Outline[]>(() => {
  const profile = activeGoalProfile.value;
  const shown = skillRows.value;
  if (!live.value || paused.value || screenKind.value !== 'training-skills') return [];
  if (!profile || !shown || shown.moving) return [];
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

/** 테두리가 바뀔 때마다 보낸다(앱 시작 때 한 번 연결). 그릴 수 없는 플랫폼이면 아무 일도 하지 않는다 */
export function wireSkillOutlines(): (() => void) | undefined {
  const overlay = getPlatform().overlay as WithOutlines | undefined;
  if (!overlay?.setOutlines) return undefined;
  let last = '[]';
  const send = (list: readonly Outline[]) => {
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    void overlay.setOutlines!(list).catch(() => undefined);
  };
  const stop = effect(() => send(outlines.value));
  return () => {
    stop();
    send([]);
  };
}
