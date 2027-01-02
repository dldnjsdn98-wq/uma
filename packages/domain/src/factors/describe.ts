/**
 * 판정 근거 문장. 현행 문구와 같게 만든다(골든 대조). 화면은 이 문장을 툴팁·상세에만 쓴다.
 */
import type { FactorCategory } from '@uma/schema/factors';
import type {
  AptitudeGroup,
  FactorReason,
  FactorRowReason,
  FactorRowStatus,
  FactorStatus,
} from './evaluate.ts';
import type { FactorCatalogEntry } from './catalog.ts';

export const FACTOR_CATEGORY_LABELS: Record<FactorCategory, string> = {
  stat: '청인자',
  aptitude: '적인자',
  unique: '녹인자',
  race: '경기장',
  skill: '스킬',
  scenario: '시나리오',
  awakening: '각성',
  gene: '유전자',
  hidden: '히든',
  other: '기타',
  unclassified: '미분류',
};

/** 개체의 `inheritOnly` 표시 이름. 인자 평가, 가계도, 육성의 부모 고르기가 함께 쓴다 */
export const INHERIT_ONLY_LABEL = '계승 전용';
export const FACTOR_STATUS_LABELS: Record<FactorStatus, string> = {
  pass: '통과',
  fail: '미달',
  pending: '확인 필요',
};

export const FACTOR_ROW_STATUS_LABELS: Record<FactorRowStatus, string> = {
  valid: '유효',
  mismatch: '불일치',
  pending: '확인 필요',
};

const GROUP_LABEL: Record<AptitudeGroup, string> = {
  ground: '마장',
  distance: '거리',
  style: '각질',
};

const SKILL_TEXT = {
  banned: '대회 금지 스킬',
  mismatch: '마장 또는 각질 조건 불일치',
  penalty: '자기 페널티 스킬',
  'static-match': '마장·각질 정적 조건 일치',
  dynamic: '정적 조건 통과 · 순위·발동·미확인 조건 확인 필요',
  'no-data': '조건 데이터 미확인',
} as const;

export function describeRowReason(r: FactorRowReason): string {
  switch (r.code) {
    case 'unreviewed':
      return '이름·별 수 및 개체 소속 확인 필요';
    case 'unclassified':
      return '분류를 선택해 주세요 · 효과 데이터 확인 필요';
    case 'aptitude-unknown':
      return `${GROUP_LABEL[r.group]} 조건 미확인`;
    case 'aptitude':
      return `선택 ${GROUP_LABEL[r.group]}: ${r.selected} · ${r.factor}${r.valid ? ' 일치' : ' 비유효'}`;
    case 'aptitude-name':
      return '적성 인자명 확인 필요';
    case 'skill': {
      const base = SKILL_TEXT[r.reason];
      return r.selection.length ? `${base} · 선택 ${r.selection.join(', ')}` : base;
    }
    case 'no-goal':
      return '목표 미설정 · 조건 미확인';
    case 'awakening-unknown':
      return '각성 힌트 조건 미확인';
    case 'custom':
      return '사용자 분류 · 대회별 효과 데이터 미확인';
    case 'unconditional':
      return '조건 없는 능력치 인자 · 계승 발동 보장 아님';
    case 'note':
      return r.text;
    case 'unverified':
      return '효과·한섭 적용 확인 필요';
  }
}

const UNKNOWN_FIT = '유효한지 미리 알 수 없는 인자';

/** 최소 종 수를 아직 채울 수도 있는 까닭. 사용자가 할 일을 먼저 말한다 */
const minPending = (r: Extract<FactorReason, { code: 'min' }>): string =>
  r.toConfirm
    ? '확인할 인자가 있어요'
    : r.incomplete
      ? '빠진 인자가 있을 수 있어요'
      : `${UNKNOWN_FIT}가 있어요`;

export function describeReason(r: FactorReason): string {
  switch (r.code) {
    case 'min':
      return `${r.kind === 'skills' ? '유효 스킬' : '확인한 히든'} ${r.actual}종, 기준은 ${r.min}종이에요${r.pending ? `. ${minPending(r)}` : ''}`;
    case 'required-missing':
      return `조건 인자 ${r.name} ${r.stars}★ 이상이 없어요`;
    case 'required-unreviewed':
      return `조건 인자 ${r.name}: 확인이 필요해요`;
    case 'required-stars':
      return `조건 인자 ${r.name}: 별이 모자라요`;
    case 'required-row':
      return `조건 인자 ${r.name}: ${describeRowReason(r.reason)}`;
    case 'incomplete':
      return '전체 목록을 아직 확인하지 않았어요';
    case 'uncertain': {
      const unknown = r.count - r.toConfirm;
      if (!r.toConfirm) return `${UNKNOWN_FIT}가 ${unknown}종 있어요`;
      const todo = `확인할 인자가 ${r.toConfirm}종 있어요`;
      return unknown ? `${todo}. ${UNKNOWN_FIT}도 ${unknown}종 있어요` : todo;
    }
    case 'empty':
      return '넣은 인자가 없어요';
    case 'estimated-race':
      return '대회 조건이 아직 예상이에요';
    case 'no-goal':
      return '목표를 정하면 대회 조건으로 판정해요';
    case 'ok':
      return '저장한 기준을 모두 채웠어요';
  }
}

/** 인자 효과 한 줄(현행 factorEffect, 도감 정보). 모르면 빈 문자열 */
export function describeFactorEffect(
  known:
    | Pick<
        FactorCatalogEntry,
        'effectKind' | 'hintSkillName' | 'stat' | 'aptitude' | 'note' | 'category'
      >
    | undefined,
): string {
  if (!known) return '';
  switch (known.effectKind) {
    case 'randomStats':
      return '계승 시 무작위 능력치 상승 · 수치·발동 확률 미산정';
    case 'skillHint':
      return `${known.hintSkillName ?? '스킬'} 스킬 힌트 · 한섭 힌트 레벨 미검증`;
    case 'stat':
      return `${known.stat ?? '능력치'} 상승 · 한섭 상승량 미검증`;
    case 'aptitude':
      return `${known.aptitude ?? '적성'} 적성 상승 · 한섭 발동 확률 미검증`;
  }
  if (known.hintSkillName && known.category !== 'stat' && known.category !== 'aptitude')
    return `${known.hintSkillName} 스킬 힌트`;
  return known.note ?? '';
}
