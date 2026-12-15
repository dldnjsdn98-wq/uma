/**
 * 사진 보유 등록(IMP-01): 서포트 카드 목록 사진에서 돌파(마름모 4개)를 읽는다.
 *
 * 사진에는 실시간 인식(T04)의 화면 프로필 영역이 없어서, 카드 사각형은 대조 homography로 옮긴 템플릿 사각형
 * (`MatchHit.box`)에서 구한다. 사각형 하나하나는 가끔 크게 어긋나므로(반복 무늬·가려짐) 격자로 다듬는다.
 *  1) 크기: 정상 사각형(크기 중앙값 ±12%)의 폭·높이 중앙값 하나를 모든 카드에 쓴다
 *  2) 위치: 같은 줄(세로 0.5장 이내)·같은 열(가로 0.5장 이내)의 정상 사각형 중심 중앙값으로 맞춘다
 *  3) 마름모 자리(PHOTO_LIMIT_BREAK, 카드 사각형 비율)에서 조금 옮겨 가며 읽는다(readLimitBreakNear)
 * 카드 사각형은 템플릿 전체(바깥 테두리 포함)라 T04 프로필의 그림 사각형과 기준이 달라 값도 따로 둔다.
 * 정상 사각형이 3개 미만이면 읽지 않는다(null).
 */
import type { LimitBreakSpec } from '@uma/schema/capture';
import type { CandidateGroup } from './group.ts';
import type { Rect, RgbaImage } from './image.ts';
import { readLimitBreakNear, type LimitBreakValue } from './limit-break.ts';

/**
 * 사진용 돌파 마름모 자리·색(갤럭시 폴드 서포트 목록 실측, 카드 사각형 = 템플릿 전체).
 * 실기기 4장 90장에서 첫 칸 0.083~0.09·0.89~0.897, 반경 0.015~0.025, 탐색 0~0.03 모두 90/90이라 가운데 값을 쓴다.
 * 켜진 마름모는 왼쪽이 밝은 청록 그라데이션이라(첫 칸 약 (160,207,215)) 켜짐 기준색을 여럿 둔다.
 * 꺼진 마름모는 R≈G≈B 회색.
 */
export const PHOTO_LIMIT_BREAK: LimitBreakSpec = {
  first: [0.09, 0.89],
  step: 0.1225,
  radius: 0.02,
  count: 4,
  lit: [
    [50, 212, 222],
    [95, 212, 222],
    [125, 210, 218],
    [150, 208, 215],
  ],
  unlit: [
    // 꺼진 첫 칸은 약간 푸른 회색
    [192, 202, 208],
    [195, 188, 195],
    [215, 213, 205],
    [185, 183, 188],
    [172, 171, 174],
  ],
  tolerance: 45,
};

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** 대조 묶음들의 대표 사각형을 격자로 다듬는다(좌표는 groups와 같은 이미지 기준) */
export function photoCardRects(groups: readonly CandidateGroup[]): (Rect | null)[] {
  const boxes = groups.map((g) => g.hits[0]?.box ?? null);
  const sized = boxes.filter((b): b is Rect => !!b);
  if (sized.length < 3) return groups.map(() => null);
  const mw = median(sized.map((b) => b.width));
  const mh = median(sized.map((b) => b.height));
  const good = (b: Rect | null | undefined): b is Rect =>
    !!b && Math.abs(b.width / mw - 1) <= 0.12 && Math.abs(b.height / mh - 1) <= 0.12;
  const goods = boxes.filter(good);
  if (goods.length < 3) return groups.map(() => null);
  const w = median(goods.map((b) => b.width));
  const h = median(goods.map((b) => b.height));
  const centers = goods.map((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }));
  return groups.map((g, i) => {
    const b = boxes[i];
    // 기준 중심: 정상 사각형이면 그 중심, 아니면 대조 중심
    const cx0 = good(b) ? b.x + b.width / 2 : g.x;
    const cy0 = good(b) ? b.y + b.height / 2 : g.y;
    const row = centers.filter((c) => Math.abs(c.y - cy0) <= h * 0.5).map((c) => c.y);
    const col = centers.filter((c) => Math.abs(c.x - cx0) <= w * 0.5).map((c) => c.x);
    const cy = row.length ? median(row) : cy0;
    const cx = col.length ? median(col) : cx0;
    return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
  });
}

/** 묶음마다 대표 카드의 돌파(모르면 null). 마름모가 사진 밖이면 null */
export function readPhotoLimitBreaks(
  img: RgbaImage,
  groups: readonly CandidateGroup[],
  spec: LimitBreakSpec = PHOTO_LIMIT_BREAK,
  slack = 0.015,
): LimitBreakValue[] {
  return photoCardRects(groups).map((art) =>
    art ? readLimitBreakNear(img, art, spec, slack).value : null,
  );
}
