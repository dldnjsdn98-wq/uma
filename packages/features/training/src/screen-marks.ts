/**
 * 게임 화면 위에 그리는 것을 한곳에서 보낸다(안드로이드): 스킬 화면의 목표 테두리(TRN-12)와 추천(T26).
 * `setOutlines`는 줄 때마다 전체를 바꾸므로 부르는 곳이 여기 하나여야 한다. 화면에 표시만 하고 게임을 누르지 않는다.
 */
import { batch, computed, effect, signal } from '@preact/signals';
import { appSettings } from '@uma/feature-shell/selectors';
import type { BubbleLine, OverlayOutline } from '@uma/platform';
import { getPlatform } from '@uma/runtime';
import { onScreenDiag } from './advice/advice-diag.ts';
import { NOTHING } from './advice/on-screen.ts';
import { onScreenNow } from './advice/on-screen-state.ts';
import { logChanges, overlayState } from './overlay-state.ts';
import { outlines } from './skill-outlines.ts';
import { watchRows } from './skill-rows.ts';

/** 실패한 뒤 다시 보내는 간격(ms). 권한이 없으면 계속 실패하므로 몇 번만 한다 */
const RETRY_MS = [500, 1000, 2000, 4000];
/** 두르던 자리를 잃고 한 줄로 바꾸기 전에 기다리는 시간. 다른 훈련을 고르면 단추가 움직이는 동안 자리를 모른다 */
const HOLD_MS = 1000;

/**
 * 바뀐 값만 보낸다. 실패하면 간격을 늘려 다시 보낸다: 화면이 멈춰 있으면 다음 갱신이 오지 않고, 지우기에 실패하면
 * 옛 표시가 남는다. 그 사이 새 값이 오면 그것으로 바꾼다
 */
function sender<T>(
  post: (v: T) => Promise<boolean>,
  first: T,
  answered?: (ok: boolean, v: T, again: boolean) => void,
) {
  let last = JSON.stringify(first);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** 보낸 횟수. 앞서 보낸 것의 늦은 답을 지금 것의 답으로 받지 않게 한다 */
  let sends = 0;
  const changed = (v: T) => JSON.stringify(v) !== last;
  const send = (v: T, again = false) => {
    if (!changed(v) && !again) return;
    last = JSON.stringify(v);
    clearTimeout(timer);
    const mine = ++sends;
    const attempt = (n: number) =>
      void post(v)
        .catch(() => false)
        .then((ok) => {
          if (sends !== mine) return;
          const more = !ok && n < RETRY_MS.length;
          answered?.(ok, v, more);
          if (more) timer = setTimeout(() => attempt(n + 1), RETRY_MS[n]);
        });
    attempt(0);
  };
  return { changed, send };
}

/** 표시가 바뀔 때마다 보낸다(앱 시작 때 한 번 연결). 안드로이드가 아니면 아무 일도 하지 않는다 */
export function wireScreenMarks(): (() => void) | undefined {
  const { kind, overlay } = getPlatform();
  if (kind !== 'android' || !overlay) return undefined;

  /** 마지막으로 보낸 테두리의 결과. wait = 아직 답이 없음 */
  const drawn = signal<'wait' | 'ok' | 'failed'>('ok');
  const toOutlines = sender<readonly OverlayOutline[]>(
    (list) => overlay.setOutlines(list),
    [],
    // 지우기에 실패했으면 옛 테두리가 남아 있을 수 있어, 다시 보내는 동안에는 한 줄을 보이지 않는다
    (ok, sent, again) => {
      if (sent.length) circled = ok ? textNow() : null;
      drawn.value = ok ? 'ok' : again && !sent.length ? 'wait' : 'failed';
    },
  );
  const toLine = sender<BubbleLine | null>((line) => overlay.setBubbleLine(line), null);

  /** 스킬 화면에는 추천의 자리가 없어 둘이 겹치지 않는다. 겹치면 스킬 테두리만 그린다 */
  const advice = computed(() => (outlines.value.length ? NOTHING : onScreenNow.value));
  const list = computed<readonly OverlayOutline[]>(() =>
    advice.value.outline ? [advice.value.outline] : outlines.value,
  );
  const textNow = () => advice.peek().line?.text ?? null;
  /** 마지막으로 테두리를 그린 추천의 글자 */
  let circled: string | null = null;
  /** 자리를 막 잃어 한 줄을 미루는 추천. 화면이 멈춰 프레임이 오지 않아도 풀리게 타이머로 푼다 */
  const held = signal<string | null>(null);
  let holding: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    clearTimeout(holding);
    held.value = null;
  };
  const stopHold = effect(() => {
    const { outline, line: now } = advice.value;
    if (outline) return release();
    // 같은 추천을 기다리는 중이다(피할 자리만 바뀜)
    if (now && now.text === held.peek()) return;
    release();
    if (now && now.text === circled) {
      held.value = now.text;
      holding = setTimeout(release, HOLD_MS);
    }
    circled = null;
  });
  /** 지금 보일 한 줄. 버블이 없으면 보내지 않고, 다시 뜨면 보낸다 */
  const line = computed(() => {
    const { outline, line: text } = advice.value;
    if (!overlayState.value.open || drawn.value === 'wait') return null;
    if (!outline && text?.text === held.value) return null;
    return outline && drawn.value === 'ok' ? null : text;
  });
  /**
   * 한 줄을 먼저 지우고 테두리를 보내고, 테두리의 답을 받은 뒤에 한 줄을 보인다: 둘이 함께 뜨거나, 그리는 사이 옛 한 줄이 남지
   * 않는다
   */
  const post = (now: readonly OverlayOutline[]) =>
    batch(() => {
      drawn.value = 'wait';
      toLine.send(null);
      toOutlines.send(now, true);
    });

  const stopWatch = effect(() => watchRows(appSettings.value.skillOutlines));
  const stop = effect(() => {
    const now = list.value;
    // 보낸 뒤의 답(`drawn`)에도 다시 돌게 먼저 읽는다
    const text = line.value;
    if (toOutlines.changed(now)) post(now);
    else toLine.send(text);
  });
  const offLog = logChanges(
    computed(() => {
      const { outline, spot, id } = advice.value;
      if (drawn.value === 'wait' || held.value) return null;
      if (!id || (!line.value && !(outline && drawn.value === 'ok'))) return onScreenDiag(null);
      return onScreenDiag(
        line.value ? { line: outline ? 'failed' : 'nospot', id } : { outline: spot!, id },
      );
    }),
  );
  // 네이티브가 스스로 지운 테두리(가려짐·회전)를 다시 그릴 수 있게 됨: 목록이 그대로여도 다시 보낸다(D67).
  // 그릴 것이 없으면 두고, 실패한 지우기를 다시 보내는 중이면 그대로 이어 간다
  const offLost = overlay.onOutlinesLost(() => {
    if (list.peek().length) post(list.peek());
  });
  return () => {
    offLost();
    offLog();
    stopHold();
    release();
    stop();
    stopWatch();
    watchRows(false);
    toOutlines.send([]);
    toLine.send(null);
  };
}
