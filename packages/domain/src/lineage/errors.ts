/**
 * 가계도 엔진 오류는 코드 + 파라미터로 돌려준다(문장은 화면 패키지의 messages).
 */
export type LineageErrorCode =
  // 입력
  | 'runner-missing'
  | 'output-off-race'
  | 'required-too-many'
  | 'required-unknown'
  | 'required-unreleased'
  | 'pins-too-many'
  | 'pin-not-required'
  | 'required-unplaceable'
  | 'pin-conflict'
  | 'seed-turf'
  | 'precise-slot-conflict'
  // 탐색 결과
  | 'beam-empty'
  | 'interrupted'
  | 'no-feasible'
  | 'search-exhausted'
  | 'search-pending'
  // 윗세대·보유
  | 'own-parent-missing'
  | 'branch-own-gp'
  | 'stage-two-rentals'
  | 'rental-red-off-race'
  | 'runner-start'
  | 'parent-correction'
  | 'foundation'
  | 'check-failed'
  | 'ownership-rental'
  | 'ownership-unowned'
  | 'ownership-pair'
  // 트리 입력·제약
  | 'draft-size'
  | 'draft-index'
  | 'draft-instance'
  | 'draft-card'
  | 'draft-mode-empty'
  | 'draft-mode-slot'
  | 'draft-factor'
  | 'lock-conflict'
  | 'rental-conflict'
  // 대여 이력
  | 'rental-position'
  | 'rental-body'
  | 'rental-card'
  | 'rental-factor'
  | 'rental-duplicate'
  // 편집
  | 'move-runner'
  | 'move-empty'
  | 'move-rental'
  | 'move-exact'
  | 'move-branch'
  | 'move-include'
  | 'swap-nested'
  | 'candidate-locked'
  | 'candidate-rental';

export interface LineageFailure {
  code: LineageErrorCode;
  /** 관련 트리 인덱스 */
  index?: number;
  /** 스킬 이름·카드 id 등 */
  name?: string;
}

export class LineageError extends Error {
  readonly failure: LineageFailure;
  constructor(code: LineageErrorCode, extra: Omit<LineageFailure, 'code'> = {}) {
    super(
      code +
        (extra.index !== undefined ? ` #${extra.index}` : '') +
        (extra.name ? ` ${extra.name}` : ''),
    );
    this.name = 'LineageError';
    this.failure = { code, ...extra };
  }
}

export const fail = (
  code: LineageErrorCode,
  extra: Omit<LineageFailure, 'code'> = {},
): LineageFailure => ({
  code,
  ...extra,
});

/** 예외를 실패 값으로(LineageError가 아니면 다시 던진다) */
export function asFailure(e: unknown): LineageFailure {
  if (e instanceof LineageError) return e.failure;
  throw e;
}
