import { describe, expect, it } from 'vitest';
import { createIntentBus, IntentError } from './intent-bus.ts';

type Map = {
  'a.double': { payload: number; result: number };
  'b.hello': { payload: { name: string }; result: string };
};

describe('createIntentBus', () => {
  it('등록한 처리기로 요청을 보낸다', async () => {
    const bus = createIntentBus<Map>();
    bus.register('a', { 'a.double': (n) => n * 2 });
    bus.register('b', { 'b.hello': async ({ name }) => `안녕 ${name}` });
    expect(await bus.send('a.double', 21)).toBe(42);
    expect(await bus.send('b.hello', { name: '공방' })).toBe('안녕 공방');
  });

  it('받는 쪽이 없으면 IntentError', async () => {
    const bus = createIntentBus<Map>();
    await expect(bus.send('a.double', 1)).rejects.toBeInstanceOf(IntentError);
    expect(bus.has('a.double')).toBe(false);
  });

  it('같은 intent를 두 기능이 받으면 오류, 앞서 등록한 것은 되돌린다', () => {
    const bus = createIntentBus<Map>();
    bus.register('a', { 'a.double': (n) => n });
    expect(() => bus.register('x', { 'b.hello': () => '', 'a.double': (n) => n })).toThrow(
      IntentError,
    );
    expect(bus.has('b.hello')).toBe(false);
  });

  it('해제하면 더 이상 받지 않는다', () => {
    const bus = createIntentBus<Map>();
    const off = bus.register('a', { 'a.double': (n) => n });
    off();
    expect(bus.has('a.double')).toBe(false);
  });
});
