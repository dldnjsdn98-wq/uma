import { describe, expect, it } from 'vitest';
import { isPanelInbound, isPanelToApp, parseMessage } from './protocol.ts';
import { deliver, subscribeOverlay } from './subscribe.ts';

describe('패널 메시지', () => {
  it('들어오는 메시지 모양을 검사한다', () => {
    expect(isPanelInbound({ type: 'status', text: '캡처 중' })).toBe(true);
    expect(isPanelInbound({ type: 'route', route: '/training/overlay' })).toBe(true);
    expect(isPanelInbound({ type: 'route' })).toBe(false);
    expect(isPanelInbound({ type: 'eval', code: 'x' })).toBe(false);
    expect(isPanelInbound(null)).toBe(false);
  });

  it('앱으로 넘길 패널 메시지만 고른다', () => {
    expect(isPanelToApp({ type: 'open-setup' })).toBe(true);
    expect(isPanelToApp({ type: 'ready' })).toBe(true);
    expect(isPanelToApp({ type: 'open-app' })).toBe(false);
  });

  it('깨진 JSON은 null', () => {
    expect(parseMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMessage('{oops')).toBeNull();
    expect(parseMessage(3)).toBeNull();
  });
});

describe('subscribeOverlay', () => {
  it('구독 전 값도 받고, 끊으면 더 받지 않는다', () => {
    deliver('/p', 1);
    const got: unknown[] = [];
    const off = subscribeOverlay('/p', (d) => got.push(d));
    deliver('/p', 2);
    deliver('/q', 9);
    off();
    deliver('/p', 3);
    expect(got).toEqual([1, 2]);
  });
});
