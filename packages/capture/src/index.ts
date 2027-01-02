/**
 * @uma/capture — 게임 화면 실시간 인식 파이프라인(CAP, T04).
 * FrameSource(창 캡처·화면 공유는 @uma/platform, 영상·이미지는 여기) → 샘플러 → 분석기(판별·스크롤) → 인식기 → 사건.
 * 프레임은 기기 안 메모리에서만 다루고 저장·전송하지 않는다.
 */
export type {
  Frame,
  FrameBitmap,
  FrameSource,
  FrameSourceKind,
  CaptureSourceInfo,
  FactorRerollRow,
  RecognitionEvent,
  RecognitionTarget,
  RgbaPixels,
  ScreenKind,
  ScreenLayout,
  ScreenProfile,
  ScreenProfilesFile,
  NormRect,
} from '@uma/schema/capture';
export { SCREEN_KINDS, isRgbaPixels } from '@uma/schema/capture';
export * from './sampler.ts';
export * from './sources.ts';
export * from './profiles.ts';
export * from './registry.ts';
export * from './pipeline.ts';
export * from './android.ts';
export * from './diag.ts';
export * from './snapshot.ts';
export { BASE_FACTORS, factorNamesOf } from './factor-names.ts';
export { ownershipRecognizer } from './recognizers/ownership.ts';
export { matchScore, alternativesOf } from './recognizers/candidates.ts';
export {
  factorRecognizer,
  factorResultRecognizer,
  createNameDictionary,
  editDistance,
  cleanOcrText,
  factorKey,
  fixTrailingSymbol,
  type NameDictionary,
} from './recognizers/factor.ts';
export { factorRerollRecognizer } from './recognizers/factor-reroll.ts';
export { addRange, subtractRanges, type Range } from './recognizers/ranges.ts';
export {
  createSupportNameIndex,
  crossCheck,
  type CrossCheck,
  type NameMatch,
  type SupportName,
  type SupportNameIndex,
} from './recognizers/support-name.ts';
export {
  menuExitRecognizer,
  MENU_LEFT_FRAMES,
  type MenuExitOptions,
} from './recognizers/training-menu-exit.ts';
export {
  trainingHudRecognizer,
  trainingMenuRecognizer,
  trainingEventRecognizer,
  trainingHintRecognizer,
  trainingSkillsRecognizer,
  trainingLearnedRecognizer,
  trainingStartRecognizer,
  trainingSpotsRecognizer,
  trainingCover,
  type TrainingCover,
} from './recognizers/training.ts';
export type { TrainingRecognitionEvent, CandidateAlternative } from '@uma/schema/capture';
export { factorCovered, ownerCovered } from './recognizers/factor-cover.ts';

import { ownershipRecognizer } from './recognizers/ownership.ts';
import { factorRecognizer, factorResultRecognizer } from './recognizers/factor.ts';
import { factorRerollRecognizer } from './recognizers/factor-reroll.ts';
import type { RecognizerRegistry } from './registry.ts';

/** 기본 인식기 4종(말 보유·서포트+돌파·인자·재획득 회차)을 등록한다. 돌려준 함수로 모두 해제 */
export function registerDefaultRecognizers(registry: RecognizerRegistry): () => void {
  const offs = [
    registry.register('ownership:cards', () => ownershipRecognizer('cards')),
    registry.register('ownership:supports', () => ownershipRecognizer('supports')),
    registry.register('factor', () => factorRecognizer({ people: true })),
    registry.register('factor-reroll', factorRerollRecognizer),
  ];
  return () => offs.forEach((off) => off());
}

import type { PickedRows } from './recognizers/training-skills.ts';
import {
  trainingEventRecognizer,
  trainingHintRecognizer,
  trainingHudRecognizer,
  trainingMenuRecognizer,
  trainingSkillsRecognizer,
  trainingLearnedRecognizer,
  trainingStartRecognizer,
  trainingSpotsRecognizer,
} from './recognizers/training.ts';

/**
 * 육성 화면 인식기 5종(T15: HUD·이벤트·힌트·스킬·시작 화면)과 결과 인자(육성 끝의 인자획득 화면, 인자 상세)를 등록한다.
 * 안드로이드(T19)도 같은 등록을 쓴다. 돌려준 함수로 모두 해제
 */
export function registerTrainingRecognizers(registry: RecognizerRegistry): () => void {
  /** 스킬 화면에서 고른 줄: 확인 창에서 이름을 못 읽었을 때 쓴다 */
  const picked: PickedRows = new Map();
  const offs = [
    registry.register('training:hud', trainingHudRecognizer),
    registry.register('training:menu', trainingMenuRecognizer),
    registry.register('training:event', trainingEventRecognizer),
    registry.register('training:hint', trainingHintRecognizer),
    registry.register('training:skills', () => trainingSkillsRecognizer(picked)),
    registry.register('training:learned', () => trainingLearnedRecognizer(picked)),
    registry.register('training:start', trainingStartRecognizer),
    // 앞의 인식기들이 그 프레임에서 본 것을 모아 낸다: 뒤에 둔다(T26)
    registry.register('training:spots', trainingSpotsRecognizer),
    registry.register('factor', factorRecognizer),
    registry.register('factor-result', factorResultRecognizer),
  ];
  return () => offs.forEach((off) => off());
}
