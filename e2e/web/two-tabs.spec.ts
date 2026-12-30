import { expect, test } from '@playwright/test';
import { storedRecord } from '../helpers.ts';

/** 탭 두 개에서 설정을 바꿔도 앞 탭이 바꾼 값이 남는다(D285). 탭 사이의 실시간 동기화는 하지 않는다 */
test('다른 탭이 바꾼 설정을 덮지 않는다', async ({ context, page: first }) => {
  await first.goto('./#/settings');
  const second = await context.newPage();
  await second.goto('./#/settings');
  await expect(second.getByRole('radio', { name: '조밀' })).toBeVisible();

  await first.getByRole('radio', { name: '어둡게' }).click();
  await expect
    .poll(async () => (await storedRecord(first, 'shell.settings'))?.colorMode)
    .toBe('dark');
  await second.getByRole('radio', { name: '조밀' }).click();
  await expect
    .poll(async () => await storedRecord(second, 'shell.settings'))
    .toMatchObject({ colorMode: 'dark', density: 'compact' });
  // 뒤에 바꾼 탭의 화면도 저장된 값과 같아진다
  await expect(second.getByRole('radio', { name: '어둡게' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});
