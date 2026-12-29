/**
 * 스킬 습득 화면의 목표 스킬 테두리(TRN-12, 안드로이드). 그릴 줄을 고른다. 보내기는 `screen-marks.ts`가 한다.
 * 화면에 표시만 하고 게임을 누르지 않는다. 좌표와 등급만 넘기고 화면 그림은 다루지 않는다.
 */
import { computed } from '@preact/signals';
import { skillOutlines } from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { appSettings } from '@uma/feature-shell/selectors';
import type { OverlayOutline } from '@uma/platform';
import { skills, tiers } from './data.ts';
import { m } from './messages.ts';
import { gradeOf } from './model.ts';
import { otherRunner } from './skill-owner.ts';
import { skillReads, skillRows } from './skill-rows.ts';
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
