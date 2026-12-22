// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import type { SkillJudgement } from '@uma/domain/conditions';
import { VerdictBadge } from './VerdictBadge.tsx';

afterEach(cleanup);
const judgement = (o: Partial<SkillJudgement>): SkillJudgement => ({
  verdict: 'dynamic',
  reason: 'dynamic',
  matches: 0,
  unknownKeys: [],
  ...o,
});

describe('판정 표시', () => {
  it('남은 조건이 있으면 확인 필요 대신 그 조건을 보인다', () => {
    const remaining = {
      label: '종반 발동',
      details: ['구간 ≥ 종반, 순위 ≤ 3'],
      basis: 'race' as const,
    };
    render(<VerdictBadge row={{ judgement: judgement({}), remaining }} />);
    expect(screen.getByText('종반 발동').getAttribute('title')).toContain('구간 ≥ 종반, 순위 ≤ 3');
    expect(screen.queryByText('확인 필요')).toBeNull();
  });

  it('조건 데이터가 없는 스킬만 확인 필요로 둔다', () => {
    render(<VerdictBadge row={{ judgement: judgement({ reason: 'no-data' }), remaining: null }} />);
    expect(screen.getByText('확인 필요')).toBeTruthy();
  });

  it('다른 판정은 그대로다', () => {
    render(
      <VerdictBadge
        row={{ judgement: judgement({ verdict: 'ok', reason: 'static-match' }), remaining: null }}
      />,
    );
    expect(screen.getByText('적합')).toBeTruthy();
  });
});
