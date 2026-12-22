// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import { ZERO } from '@uma/domain/income';
import { PhoneResources } from './rewards.tsx';

afterEach(cleanup);
const text = (v: object) =>
  render(<PhoneResources value={{ ...ZERO, ...v }} />).container.textContent;

describe('폰 표의 티켓·조각 줄(C6)', () => {
  it('0인 재화는 빼고, 부족분(음수)은 남긴다', () => {
    expect(text({ jewels: 100, charTickets: 3 })).toBe('육성마 티켓 3');
    expect(text({ supportTickets: -2, shards: 5 })).toBe('서포트 티켓 -2, 조각 5');
  });

  it('모두 0이면 없음을 한 번만 적는다', () => {
    expect(text({ jewels: 100 })).toBe('티켓, 조각 없음');
  });
});
