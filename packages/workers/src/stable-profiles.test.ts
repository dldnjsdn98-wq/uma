import { describe, expect, it } from 'vitest';
import { createProfileStabilizer } from './stable-profiles.ts';

describe('createProfileStabilizer', () => {
  it('내용이 같은 복제본이면 처음 배열을 돌려주고, 내용이 바뀌면 새 배열', () => {
    const stable = createProfileStabilizer<{ id: string }>();
    const a = [{ id: 'p' }];
    expect(stable(a)).toBe(a);
    expect(stable(structuredClone(a))).toBe(a);
    const b = [{ id: 'q' }];
    expect(stable(b)).toBe(b);
    expect(stable(structuredClone(b))).toBe(b);
  });
});
