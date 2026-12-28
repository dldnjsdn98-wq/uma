/**
 * 추천을 게임 화면 위 어디에 보일지(T26, 안드로이드): 테두리 하나, 버블 옆 한 줄, 또는 없음. 추천 자체는 여기서 정하지 않는다.
 * 글자는 버블 카드의 제목과 같은 말이다. 순수 계산
 */
import type { BubbleLine, OverlayOutline } from '@uma/platform';
import type { NormRect, TrainingRecognitionEvent } from '@uma/schema/capture';
import { m } from '../messages.ts';

/** 인식 사건 `training-spots`에서 쓰는 것 */
export type AdviceSpots = Pick<
  Extract<TrainingRecognitionEvent, { type: 'training-spots' }>,
  'key' | 'screen' | 'spots' | 'avoid'
>;

/** 버블이 지금 보이는 추천 하나 */
export interface ShownAdvice {
  /** 테두리의 짧은 표시 */
  label: string;
  /** 한 줄에 적을 이름 */
  name: string;
  /** 진단에 적을 이름(글자가 아니라 종류) */
  id: string;
  /** 두를 자리. 화면에 단추가 없는 추천이면 null. key = 선택지를 읽은 이벤트 */
  target: { screen: 'menu'; at: number } | { screen: 'event'; at: number; key: string } | null;
}

export interface OnScreen {
  outline: OverlayOutline | null;
  /** 테두리가 없거나 그리지 못했을 때의 한 줄 */
  line: BubbleLine | null;
  /** 진단: 테두리의 자리(1부터)와 추천의 종류 */
  spot: string | null;
  id: string | null;
}

export const NOTHING: OnScreen = { outline: null, line: null, spot: null, id: null };

/** 한 줄에 넣는 선택지 글자의 길이 */
const NAME_MAX = 14;
export const cutName = (s: string) =>
  s.length > NAME_MAX ? `${s.slice(0, NAME_MAX - 1).trimEnd()}…` : s;
const box = ([x, y, w, h]: NormRect) => ({ x, y, w, h });

export function placeAdvice(shown: ShownAdvice | null, spots: AdviceSpots | null): OnScreen {
  if (!shown) return NOTHING;
  const { target, label, id } = shown;
  // 다른 화면이나 다른 이벤트의 자리면 쓰지 않는다
  const here =
    target &&
    spots?.screen === target.screen &&
    (target.screen === 'menu' || target.key === spots.key);
  const spot = here ? spots.spots[target.at] : null;
  return {
    outline: spot ? { rect: box(spot.rect), tag: box(spot.tag), tone: 'advice', label } : null,
    line: { text: m.onScreen.line(label, shown.name), avoid: spots?.avoid ?? [] },
    spot: spot ? `${target!.screen}:${target!.at + 1}` : null,
    id,
  };
}
