// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import { ZERO } from '@uma/domain/income';
import { PhoneResources, ResourceBadges } from './rewards.tsx';

afterEach(cleanup);
const text = (v: object) =>
  render(<PhoneResources value={{ ...ZERO, ...v }} />).container.textContent;

describe('폰 표의 티켓·조각 줄(C6)', () => {
  it('0인 재화는 빼고, 부족분(음수)은 남긴다', () => {
    expect(text({ jewels: 100, charTickets: 3 })).toBe('육성마 티켓\u00a03');
    expect(text({ supportTickets: -2, shards: 5 })).toBe('서포트 티켓\u00a0-2, 조각\u00a05');
  });

  it('모두 0이면 없음을 한 번만 적는다', () => {
    expect(text({ jewels: 100 })).toBe('티켓, 조각 없음');
  });
});

describe('랭크 기준 보상(D62)', () => {
  it('배지로 한 번만 알리고, 같은 말을 하는 툴팁과 초점 자리를 두지 않는다', () => {
    const { container } = render(<ResourceBadges reward={{ ...ZERO, jewels: 100 }} rankBased />);
    expect(document.body.textContent!.match(/랭크 기준/g)).toHaveLength(1);
    expect(container.querySelector('[tabindex], [role="tooltip"], [aria-describedby]')).toBeNull();
  });
});
