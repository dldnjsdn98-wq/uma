/**
 * 메카 우마무스메. 게임위드 465315 https://gamewith.jp/uma-musume/article/show/465315 (일본 서버, 총괄 확인 2026-12-25. T21에서는
 * 서버 오류로 열리지 않아 총괄이 보내 준 문장을 옮긴다) "お休み/お出かけを選んだ場合でもODゲージを1獲得でき、レース出走は
 * ODゲージに加えて研究Lvも獲得できる。良いメカギア練習がないなど練習を踏みづらい場合の選択肢として非常に有効だ。",
 * "レース出走は豊食祭に比べてスキルPtがやや稼ぎづらい点の補強にも繋がる". 레이스의 체력 소모는 다루지 않은 글이라, 체력이 낮으면
 * 휴식이 먼저라는 선은 총괄이 정했다. 메카 기어는 읽지 못한다
 */
import type { ScenarioStyle } from '../types.ts';

export const mecha: ScenarioStyle = { quietRace: true, fans: true };
