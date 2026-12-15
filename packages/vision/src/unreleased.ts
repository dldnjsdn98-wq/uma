/**
 * 사진 보유 등록: 육성 우마무스메 목록의 「미해방 육성 우마무스메」 구분 띠(초록) 찾기.
 * 띠 아래는 보유하지 않은(회색) 카드라 대조하지 않는다. 색은 T04 앱 기본 프로필 `listStop`과 같다.
 * 띠 폭은 사진 폭이 아니라 게임 열 폭 기준으로 잰다(폴드 펼침은 목록이 사진 폭의 약 57%).
 */
import type { RgbaImage } from './image.ts';
import { findColorBand } from './screen.ts';

export const UNRELEASED_BAND = Object.freeze({
  color: Object.freeze([121, 200, 11]) as readonly number[],
  tolerance: 40,
  /** 한 줄에서 띠 색이 게임 열 폭의 이만큼 이상 */
  columnFraction: 0.6,
  /** 이만큼 이어진 줄이 있어야 띠로 본다(카드 그림 속 초록과 구별) */
  minRows: 4,
});

/**
 * 띠 윗변 y(이미지 좌표). 없으면 null.
 * @param gameWidth 이 이미지 좌표에서의 게임 열 폭(= min(원본 폭, 원본 높이×9/16) × 배율)
 */
export function findUnreleasedBand(img: RgbaImage, gameWidth: number): number | null {
  const b = UNRELEASED_BAND;
  const fraction = Math.min(1, (b.columnFraction * Math.min(gameWidth, img.width)) / img.width);
  return findColorBand(img, b.color, b.tolerance, fraction, b.minRows);
}

/**
 * 띠가 있으면 그 위만 남긴다(대조 시간도 줄어든다). 띠가 맨 위면 높이 0(보유 카드 없음).
 * 좌표는 그대로(위쪽을 자르지 않으므로 결과 좌표가 원래 이미지와 같다).
 */
export function cutAboveUnreleased(
  img: RgbaImage,
  gameWidth: number,
): { image: RgbaImage; cutAt: number | null } {
  const y = findUnreleasedBand(img, gameWidth);
  if (y === null) return { image: img, cutAt: null };
  return {
    image: { width: img.width, height: y, data: img.data.subarray(0, y * img.width * 4) },
    cutAt: y,
  };
}
