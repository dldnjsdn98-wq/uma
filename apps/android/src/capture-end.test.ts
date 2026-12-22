import { describe, expect, it, vi } from 'vitest';
import { captureEnd } from './capture-end.ts';

describe('captureEnd', () => {
  it('종료 이벤트를 놓쳐도 nextFrame 답(fire)으로 끝을 안다(D87)', () => {
    const end = captureEnd(() => () => {});
    const cb = vi.fn();
    end.on(cb);
    end.fire('ended');
    expect(cb).toHaveBeenCalledExactlyOnceWith('ended');
  });

  it('이벤트도 그대로 전하고, 해제하면 둘 다 멈춘다', () => {
    let native: ((r: 'stopped' | 'ended' | 'error') => void) | null = null;
    const end = captureEnd((cb) => {
      native = cb;
      return () => (native = null);
    });
    const cb = vi.fn();
    const off = end.on(cb);
    native!('stopped');
    expect(cb).toHaveBeenCalledWith('stopped');
    off();
    end.fire('ended');
    expect(native).toBeNull();
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
