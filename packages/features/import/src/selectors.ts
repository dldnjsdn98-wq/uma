/**
 * 가져오기(실시간 인식) selector — 읽기 전용. 다른 기능·앱은 `@uma/feature-import/selectors`로만 읽는다.
 * 안드로이드 버블(T19)이 게임 화면에서 "N종 발견"을 띄울 때 쓴다.
 */
import { computed } from '@preact/signals';
import type { AndroidGameArea } from '@uma/capture/android';
import type { ScreenKind } from '@uma/schema/capture';
import { appSettings } from '@uma/feature-shell/selectors';
import {
  clock,
  frames,
  lastFrame,
  live,
  lastFrameAt,
  paused,
  factorHidden,
  lost,
  ownerHidden,
  screenKind,
  session,
  summary,
  viewing,
} from './live-state.ts';
import { catalog } from './catalog.ts';
import { ownFactors } from './live-review.ts';
import { savedEpoch, undoable } from './live-saved.ts';
import { rerollPick, rerollStatus } from './reroll-state.ts';
import { diagText } from '@uma/capture';
import { staleNote, toLiveStatus, type LiveOwn, type LiveStatus } from './live-status.ts';

export type { LiveOwn, LiveRerollPick, LiveStatus } from './live-status.ts';

export interface LiveFound {
  /** 지금 화면을 읽는 중인지 */
  running: boolean;
  /** 검토 목록에 모인 종류 수(육성 카드 + 서포트 + 인자) */
  count: number;
}

export const liveFound = computed<LiveFound>(() => {
  const s = summary.value;
  return { running: session.value !== null, count: s.cards + s.supports + s.factors };
});

/** 목록을 비우거나 새로 연결할 때마다 바뀐다. 앞에서 저장한 결과를 거둘 때 쓴다 */
export const liveEpoch = computed<number>(() => savedEpoch());

export type LiveScreen = ScreenKind;

/** 가져오기가 지금 읽은 화면의 종류. 읽지 않는 중(끊김, 일시 정지)이면 null */
export const liveScreen = computed<LiveScreen | null>(() =>
  session.value && !paused.value ? screenKind.value : null,
);

const own = computed<LiveOwn | null>(() => {
  const x = ownFactors(live.value);
  const done = undoable();
  if (!x && !done.length) return null;
  // 저장 단추가 저장할 개체들. 저장할 것이 없으면 방금 저장한(되돌릴 수 있는) 개체들
  const people = x?.ready || !done.length ? (x?.people ?? []) : done;
  // 여럿이면 마지막으로 본 본인을 앞세우고 나머지는 수로 알린다(D467)
  const lead = people.find((p) => p.person === viewing.value) ?? people.at(-1);
  const name = (lead?.cardId && catalog.value?.byId.cards.get(lead.cardId)?.label) || null;
  return {
    name,
    ...(people.length > 1 && { others: people.length - 1 }),
    ready: x?.ready ?? 0,
    check: x?.check ?? 0,
    ...(done.length && { saved: true }),
  };
});

/**
 * 실시간 인식 상태(안드로이드 버블 패널의 "가져오기" 카드, T19). 버블 배지(liveFound)와 같은 상태에서 만든다.
 * 진단 줄은 설정 '인식 진단'일 때만 채운다. 숫자·이름만 담는다(프레임·그림 없음).
 */
export const liveStatus = computed<LiveStatus>(() => {
  const s = summary.value;
  const sess = session.value;
  const last = lastFrame.value;
  const game = (
    sess?.source as { gameArea?: () => AndroidGameArea | null } | undefined
  )?.gameArea?.();
  return toLiveStatus({
    running: sess !== null,
    paused: paused.value,
    kind: screenKind.value,
    counts: { cards: s.cards, supports: s.supports, factors: s.factors },
    frames: frames.value,
    reroll: rerollStatus.value,
    rerollPick: rerollPick.value,
    own: own.value,
    covered: factorHidden.value,
    ownerHidden: lost.value && ownerHidden.value,
    diag:
      appSettings.value.showPreview && last
        ? [diagText(last, game), staleNote(lastFrameAt.value, clock.value)]
            .filter(Boolean)
            .join(' · ')
        : null,
  });
});
