/**
 * 아오하루배. 인벤 279969 https://uma.inven.co.kr/dataninfo/guide/?bidx=279969 "특훈 게이지를 빨리 쌓는것이 중요하기
 * 때문에 육성 목표 외의 레이스 출주는 1~3회 정도면 충분", "팬 수를 확보(6, 7, 12만)해야 한다는 것은 동일". 그래서 레이스는
 * 팬 수 기준으로만 낸다. 체력 15는 `ura.ts`와 같은 문장 (2026-12-25 확인). 이사장 우정이 필요 없는 것은 T21의 '팬 수 기준'
 */
import type { ScenarioStyle } from '../types.ts';

export const aoharu: ScenarioStyle = {
  camp: true,
  fans: true,
  noDirector: true,
  raceCost: 15,
};
