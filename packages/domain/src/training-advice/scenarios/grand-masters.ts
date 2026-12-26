/**
 * 그랜드 마스터즈. 인벤 296470 https://uma.inven.co.kr/dataninfo/guide/?bidx=296470 우정 훈련과 목표 레이스는 조각 2개,
 * "2배 찬스 타이밍에 따라서는 트레이닝보다 휴식이나 레이스를 중시" (2026-12-25 확인). `X2` 표시는 읽지 못해 ⓘ에만 적는다
 *
 * 연말 레이스는 GameTora https://gametora.com/umamusume/grand-masters (2026-12-26 확인): 12월 후반의 행동 뒤에 열리고 져도 전 스탯
 * 5·10·15와 Pt 40·50·60을 받는다. 이기면 더 받지만 적은 쪽을 쓴다
 */
import type { ScenarioStyle } from '../types.ts';

export const grandMasters: ScenarioStyle = {
  camp: true,
  fans: true,
  fixed: [
    { turn: 24, stats: 5, skillPt: 40 },
    { turn: 48, stats: 10, skillPt: 50 },
    { turn: 72, stats: 15, skillPt: 60 },
  ],
};
