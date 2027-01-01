// @vitest-environment jsdom
/** 무인도의 발전 Pt 줄(B11): 짧게 줄여도 뜻이 같은 때만 줄인다 */
import { cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { ScenarioPlan } from '@uma/domain/training-advice';
import { ScenarioLine } from './AdviceCard.tsx';

afterEach(cleanup);
const line = (x: Partial<ScenarioPlan>) =>
  render(<ScenarioLine plan={{ kind: 'island', gains: [], done: false, evalTurns: null, ...x }} />)
    .container.textContent;
const g = (
  stat: 'speed' | 'guts' | 'wit',
  gain: number | null,
  left: number | null,
  goal: 'ticket' | 'plan' | null = 'plan',
) => ({ stat, gain, left, goal });

describe('발전 Pt 줄', () => {
  it('지금 남은 양을 한 번만 적고, 훈련에는 오르는 양만 적는다', () => {
    expect(line({ gains: [g('speed', 60, 56), g('guts', 75, 41)], evalTurns: 3 })).toBe(
      '완성까지 발전 Pt 116: 스피 +60, 근성 +75. 평가회까지 3턴',
    );
    expect(line({ gains: [g('speed', 60, 56, 'ticket'), g('wit', 50, 66, 'ticket')] })).toBe(
      '특훈권까지 발전 Pt 116: 스피 +60, 지능 +50',
    );
  });
  it('이번에 닿는 훈련은 그렇다고 적는다', () => {
    expect(line({ gains: [g('speed', 60, 56), g('guts', 120, 0)], evalTurns: 1 })).toBe(
      '완성까지 발전 Pt 116: 스피 +60, 근성 +120 (계획 완성). 평가회까지 1턴',
    );
  });
  it('하나만 눌렀거나 셈이 안 맞으면 읽은 그대로다', () => {
    expect(line({ gains: [g('guts', 75, 41)], evalTurns: 3 })).toBe(
      '발전 Pt 근성 +75 (완성까지 41), 평가회까지 3턴',
    );
    expect(line({ gains: [g('speed', 60, 56), g('guts', 75, 40)] })).toBe(
      '발전 Pt 스피 +60 (완성까지 56), 근성 +75 (완성까지 40)',
    );
  });
  it('채웠으면 오르는 양을 적지 않는다', () => {
    expect(line({ gains: [g('speed', 60, null, null)], done: true, evalTurns: 3 })).toBe(
      '건설 계획 달성, 평가회까지 3턴',
    );
  });
  it('평가회 턴은 0턴이라고 하지 않는다', () => {
    expect(line({ done: true, evalTurns: 0 })).toBe('건설 계획 달성, 이번 턴 뒤 평가회');
  });
});
