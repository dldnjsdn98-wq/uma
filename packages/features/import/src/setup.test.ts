import { describe, expect, it, vi } from 'vitest';

const releaseOwners = vi.fn(async () => 2);
vi.mock('@uma/storage', async (orig) => ({
  ...(await orig<object>()),
  mediaOf: () => ({ releaseOwners }),
}));
vi.mock('@uma/runtime', async (orig) => ({
  ...(await orig<object>()),
  getStorage: () => ({}),
}));

describe('가져오기 setup', () => {
  it('지난 실행에서 남은 imports: media 참조를 놓는다', async () => {
    const feature = (await import('./index.ts')).default;
    await feature.setup?.();
    expect(releaseOwners).toHaveBeenCalledWith('imports:');
  });
});
