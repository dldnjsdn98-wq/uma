/**
 * 육성 도우미 계산(TRN, T15). 순수 함수만: 화면 인식 사건 → 세션 기록 → 상태(이벤트 소싱),
 * 이벤트·스킬 대조, 남은 이벤트, 힌트 표, 턴 타임라인. 데스크톱(T15)과 안드로이드(T19)가 같이 쓴다.
 */
export * from './text.ts';
export * from './catalog.ts';
export { placeSkillLine, type PlacedLine } from './skill-line.ts';
export { isOwnSkillScreen, type ShownSkillLine } from './skill-owner.ts';
export * from './session.ts';
export * from './views.ts';
export * from './events.ts';
export * from './choices.ts';
export * from './scenario.ts';
export * from './raising.ts';
export * from './result-factors.ts';
export * from './deck-skills.ts';
export * from './my-events.ts';
export * from './skill-outlines.ts';
export * from './planned-choices.ts';
export * from './race-entries.ts';
export * from './run-aptitudes.ts';
export { EVENT_OVER_MS, eventStatus, type EventStatus } from './event-progress.ts';
export * from './missing-hints.ts';
export {
  ASSIST_GUIDE,
  assistJson,
  assistSummary,
  assistText,
  type AssistAction,
  type AssistInput,
  type AssistSummary,
} from './skydive-assist.ts';
export { joinedAt } from './joined.ts';
export {
  budgetSnapshotOf,
  type BudgetSnapshotInput,
  type BudgetSnapshotValues,
} from './budget-snapshot.ts';
export * from './menu-faces.ts';
export * from './deck-evidence.ts';
export {
  learnFaces,
  withRunFaces,
  type FaceBook,
  type KnownFace,
  type RunFace,
  type SameFace,
} from './face-book.ts';
export {
  BAD_STATUSES,
  choiceAdvice,
  choiceOutcome,
  type ChoiceAdvice,
  type ChoiceAdviceInput,
  type ChoiceOutcome,
  type ChoiceReason,
  type NoChoice,
  type HintGrade,
} from './choice-advice.ts';
