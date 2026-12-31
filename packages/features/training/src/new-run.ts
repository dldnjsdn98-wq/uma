/**
 * 새 육성으로 넘어갈 때를 정한다(판정 규칙은 domain `isNewRun`). 의심스러운 HUD 하나로는 넘어가지 않고,
 * 다음 가운데 하나로 확인한다:
 * - 다음 HUD도 새 육성으로 보인다
 * - 육성 화면이 그대로인데 HUD가 바뀌지 않는다. HUD 사건은 값이 바뀔 때만 와서, 첫 턴에 머물면 다음 HUD가 한참 뒤에
 *   온다(실기기 APK 118: 12분)
 * 확인할 때까지 그 HUD는 적지 않는다.
 *
 * 턴은 되돌아갔는데 값을 아직 확인하지 못한 HUD(D126)는 근거로도 쓰지 않고 적지도 않는다. 아무것도 기억하지 않으므로,
 * 확인이 끝내 오지 않아도 다음 HUD부터 그대로 이어진다
 */
import { hudTurn, type TrainingEntryBody } from '@uma/domain/training';

type Hud = Extract<TrainingEntryBody, { kind: 'hud' }>;

/** 같은 HUD가 이만큼(ms) 이어지면 스쳐 간 오독이 아니라고 본다 */
export const NEW_RUN_STILL_MS = 2500;

export interface NewRunWatch<T extends { body: Hud }> {
  /** append = 지금 세션에 적기, hold = 아직 모름(적지 않음), 배열 = 새 세션으로(그 세션에 차례로 적을 HUD) */
  hud(x: T, now: number): 'append' | 'hold' | T[];
  /** 프레임마다: 기다리던 HUD가 확인됐으면 그것(새 세션으로), 아니면 null */
  frame(onHud: boolean, now: number): T[] | null;
  /** 새 육성인지 기다리는 중(마지막 HUD를 적지 않음) */
  waiting(): boolean;
  /** 사용자가 이 기록으로 되돌림: 새 육성으로 보이는 HUD가 이어지는 동안은 다시 넘어가지 않는다 */
  dismiss(session: string): void;
}

const turnOf = ({ body }: { body: Hud }) => hudTurn(body) ?? 0;

export function newRunWatch<T extends { body: Hud }>(
  evidence: (hud: Hud) => 'yes' | 'unsure' | 'no',
  /** 지금 기록. 기다리던 것과 되돌린 표시는 그 기록에만 해당한다(2-B3) */
  session: () => string | null,
): NewRunWatch<T> {
  let held: { x: T; at: number } | null = null;
  /** 되돌린 기록 */
  let undone: string | null = null;
  /** 값을 확인하지 못해 적지 않은 HUD가 마지막이다 */
  let unsure = false;
  /** 위의 것을 정한 기록 */
  let seenIn = session();
  const follow = () => {
    if (seenIn === session()) return;
    seenIn = session();
    held = null;
    unsure = false;
  };
  return {
    hud(x, now) {
      follow();
      const dismissed = undone !== null && undone === seenIn;
      const seen = evidence(x.body);
      unsure = seen === 'unsure' && !dismissed;
      // 되돌린 뒤에는 같은 key의 확인된 HUD가 덮으므로 적어도 된다(상태 계산도 확인 전에는 쓰지 않는다)
      if (seen === 'unsure') return dismissed ? 'append' : 'hold';
      if (seen === 'no') {
        held = null;
        undone = null;
        return 'append';
      }
      if (dismissed) return 'append';
      if (held) {
        // 기다리던 HUD도 새 육성의 턴이다. 턴이 거꾸로면 잘못 읽은 것이라 뺀다
        const first = held.x;
        held = null;
        return turnOf(first) <= turnOf(x) ? [first, x] : [x];
      }
      held = { x, at: now };
      return 'hold';
    },
    frame(onHud, now) {
      follow();
      if (!held || !onHud || now - held.at < NEW_RUN_STILL_MS) return null;
      const { x } = held;
      held = null;
      // 그 사이 다른 세션을 열었거나 턴을 고쳤을 수 있다
      return evidence(x.body) === 'yes' ? [x] : null;
    },
    waiting() {
      follow();
      return held !== null || unsure;
    },
    dismiss(to) {
      held = null;
      unsure = false;
      undone = to;
    },
  };
}
