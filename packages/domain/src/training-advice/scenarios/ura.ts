/**
 * URA 파이널즈. 인벤 274906 https://uma.inven.co.kr/dataninfo/guide/?bidx=274906 "육성 목표 외의 레이스를 최소 3~4회 이상 출주해
 * 스킬 Pt와 팬 수를 확보해". 체력은 인벤 285693 https://uma.inven.co.kr/dataninfo/guide/?bidx=285693
 * "URA와 아오하루 시나리오에선 (…) 1착 시 위쪽 선택지는 기본 체력 소모 15" (2026-12-25 확인)
 * 육성 끝의 이벤트는 GameTora https://gametora.com/umamusume/ura-finals (2026-12-26 확인) "award 10 of every stat as well as 80 SP".
 * 해피 미크가 나오면 20·150이라 적은 쪽을 쓴다
 */
import { END_TURN } from '../limits.ts';
import type { ScenarioStyle } from '../types.ts';

export const ura: ScenarioStyle = {
  camp: true,
  weakRace: 'G1',
  fans: true,
  raceCost: 15,
  fixed: [{ turn: END_TURN, stats: 10, skillPt: 80 }],
};
