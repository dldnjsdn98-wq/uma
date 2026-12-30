/**
 * 클라이맥스. 인벤 285693 https://uma.inven.co.kr/dataninfo/guide/?bidx=285693 "2~3무지개 이상의 맛있는 훈련이 아니라면
 * 칭호에 관련된 레이스는 최우선", "레이스 승리 시 기본 체력 소모 20" (2026-12-25 확인). 성적 Pt는 GameTora
 * https://gametora.com/umamusume/trackblazer. 어느 레이스가 칭호에 드는지는 자료가 없어 말하지 않는다
 *
 * 훈련보다 먼저 둘 레이스는 중상(G3 이상)만이다. 칭호 레이스가 먼저라는 말을 OP까지 넓힐 근거가 없고, 같은 GameTora 글에서
 * 이긴 레이스의 성적 Pt는 G1 100, G2 80, G3 60, OP 40, Pre-OP 20이다. 등급의 선은 우리가 골랐다. 인벤 285710
 * https://uma.inven.co.kr/dataninfo/guide/?bidx=285710 (2026-12-25 확인)도 "중간에 1턴을 훈련 or 휴식하는 턴에는 보통 OP 대회가 있는
 * 턴"이고 "여름 합숙 외의 턴에 3무지개급 훈련이 뜬다면 레이스 대신 훈련"이라고 한다. 세 번 나가고 한 번 쉬는 것을 기본으로 하라고 해서, 이어 나가기도 세 번까지는 추천한다
 */
import type { ScenarioStyle } from '../types.ts';

export const climax: ScenarioStyle = {
  camp: true,
  raceBelow: 2,
  firstRace: 'G3',
  raceCost: 20,
  maxStreak: 3,
};
