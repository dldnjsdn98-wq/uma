/**
 * 새 육성으로 넘어갈 때를 정한다(판정 규칙은 domain `isNewRun`). 의심스러운 HUD 하나로는 넘어가지 않고,
 * 다음 가운데 하나로 확인한다:
 * - 다음 HUD도 새 육성으로 보인다
 * - 육성 화면이 그대로인데 HUD가 바뀌지 않는다. HUD 사건은 값이 바뀔 때만 와서, 첫 턴에 머물면 다음 HUD가 한참 뒤에
 *   온다(실기기 APK 118: 12분)
 * 확인할 때까지 그 HUD는 적지 않는다.
 */
import type { TrainingEntryBody } from '@uma/domain/training';

type Hud = Extract<TrainingEntryBody, { kind: 'hud' }>;

/** 같은 HUD가 이만큼(ms) 이어지면 스쳐 간 오독이 아니라고 본다 */
export const NEW_RUN_STILL_MS = 2500;

export interface NewRunWatch<T extends { body: Hud }> {
  /** append = 지금 세션에 적기, hold = 아직 모름(적지 않음), new = 새 세션으로 */
  hud(x: T, now: number): 'append' | 'hold' | 'new';
  /** 프레임마다: 기다리던 HUD가 확인됐으면 그것(새 세션으로), 아니면 null */
  frame(onHud: boolean, now: number): T | null;
  /** 사용자가 되돌림: 새 육성으로 보이는 HUD가 이어지는 동안은 다시 넘어가지 않는다 */
  dismiss(): void;
}

export function newRunWatch<T extends { body: Hud }>(isNew: (hud: Hud) => boolean): NewRunWatch<T> {
  let held: { x: T; at: number } | null = null;
  let dismissed = false;
  return {
    hud(x, now) {
      if (!isNew(x.body)) {
        held = null;
        dismissed = false;
        return 'append';
      }
      if (dismissed) return 'append';
      if (held) {
        held = null;
        return 'new';
      }
      held = { x, at: now };
      return 'hold';
    },
    frame(onHud, now) {
      if (!held || !onHud || now - held.at < NEW_RUN_STILL_MS) return null;
      const { x } = held;
      held = null;
      // 그 사이 다른 세션을 열었거나 턴을 고쳤을 수 있다
      return isNew(x.body) ? x : null;
    },
    dismiss() {
      held = null;
      dismissed = true;
    },
  };
}
