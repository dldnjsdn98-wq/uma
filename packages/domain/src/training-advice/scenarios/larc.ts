/**
 * 개선문. 인벤 301688 https://uma.inven.co.kr/dataninfo/guide/?bidx=301688 "휴식이나 일반 외출은 누르지 않는다",
 * "5월 후반~6월 전반에 반드시 체력을 확보"(시니어), 클래식 6월은 메이와의 외출, "10월 이후 레이스를 뛸 수 없어".
 * 원정(7~8월)에는 레이스가 없다: GameTora https://gametora.com/umamusume/project-larc "During these expeditions, you
 * cannot participate in any Twinkle Series races" (2026-12-25 확인)
 */
import type { ScenarioStyle } from '../types.ts';

export const larc: ScenarioStyle = {
  refill: [
    [35, 36],
    [58, 59],
  ],
  noRace: [
    [37, 40],
    [61, 64],
    [67, 72],
  ],
};
