/**
 * 육성 화면 인식기(T15, TRN-01~04). 화면의 글자·숫자·그림만 읽어 사건으로 낸다.
 * 이벤트·스킬 DB 대조와 세션 상태는 `@uma/domain/training`이 한다(안드로이드 T19도 이 인식기를 그대로 쓴다).
 *
 * - 글자 영역은 화면 프로필의 `regions`(정규화 사각형)에서 읽는다. 게임 UI가 바뀌면 프로필만 고친다.
 * - OCR은 느리다: 영역 서명이 바뀐 때만 다시 읽고(HUD), 표가 모이면 그만 읽는다(이벤트·힌트·스킬).
 * - 화면에 들어올 때마다(종류가 바뀌면) 새 key. 같은 화면에서 글자 영역이 크게 바뀌어도 새 key.
 * - 프레임은 메모리에서만 다룬다. 게임에 입력을 보내지 않는다.
 */
export { energyFromText, trainingHudRecognizer } from './training-hud.ts';
export { trainingMenuRecognizer } from './training-menu.ts';
export { trainingEventRecognizer } from './training-event.ts';
export { trainingHintRecognizer } from './training-hint.ts';
export { trainingSkillsRecognizer } from './training-skills.ts';
export { trainingLearnedRecognizer } from './training-learned.ts';
export { trainingSpotsRecognizer } from './training-spots.ts';
export { trainingStartRecognizer } from './training-start.ts';
export { trainingCover, type TrainingCover } from './training-cover.ts';
