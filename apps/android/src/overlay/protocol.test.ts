import { describe, expect, it } from 'vitest';
import { isPanelInbound, parseMessage } from './protocol.ts';
import { deliver, subscribePanel } from './subscribe.ts';

describe('패널 메시지', () => {
  it('들어오는 메시지 모양을 검사한다', () => {
    expect(isPanelInbound({ type: 'data', page: 'training', data: { v: 1 } })).toBe(true);
    expect(
      isPanelInbound({
        type: 'state',
        open: true,
        clickThrough: false,
        dark: true,
        expanded: false,
      }),
    ).toBe(true);
    expect(isPanelInbound({ type: 'state', open: true, clickThrough: false })).toBe(false);
    expect(isPanelInbound({ type: 'state', open: 'yes' })).toBe(false);
    expect(isPanelInbound({ type: 'data' })).toBe(false);
    expect(isPanelInbound({ type: 'eval', code: 'x' })).toBe(false);
    expect(isPanelInbound(null)).toBe(false);
  });

  it('깨진 JSON은 null', () => {
    expect(parseMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMessage('{oops')).toBeNull();
    expect(parseMessage(3)).toBeNull();
  });
});

describe('subscribePanel', () => {
  it('구독 전 값도 받고, 끊으면 더 받지 않는다', () => {
    deliver('training', 1);
    const got: unknown[] = [];
    const off = subscribePanel('training', (d) => got.push(d));
    deliver('training', 2);
    off();
    deliver('training', 3);
    expect(got).toEqual([1, 2]);
  });
});
