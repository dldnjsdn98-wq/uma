import { expect, test, type Locator } from '@playwright/test';
import { saveNewGoal, storedRecord } from '../helpers.ts';

/** 인자작 덱(T07): 본육성 덱의 획득 가능 스킬 드로어(DECK-05) — 넓은 화면과 폰 화면 모두 */
test.describe('인자작 덱', () => {
  test('챙길 스킬을 담으면 경우와 고를 선택지를 보여 주고, 적용하면 덱에 고정한다(DECK-14) @phone', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');

    await page.goto('./#/deck');
    await page.getByRole('button', { name: '챙길 스킬로 카드 찾기' }).click();
    // 두 스킬 모두 카시모토 리코의 외출 제안에서 갈린다(고독한 늑대를 고르면 외출이 끊긴다)
    const search = page.getByRole('combobox', { name: '챙길 스킬' });
    for (const name of ['일진광풍', '고독한 늑대']) {
      await search.fill(name);
      await page.getByRole('option', { name, exact: true }).click();
    }
    await expect(page.getByRole('heading', { name: /^경우 [1-9]/ })).toBeVisible();
    await page.getByRole('button', { name: '덱에 적용' }).click();
    await expect(page.getByText('덱에 넣었어요')).toBeVisible();
    const cards = page.getByRole('list', { name: /^추천 덱/ });
    await expect(cards.getByText('고정').first()).toBeVisible();
  });

  test('적용한 카드에서 정한 이벤트 선택지를 다시 본다(D93) @phone', async ({ page }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('button', { name: '챙길 스킬로 카드 찾기' }).click();
    // 나카야마 페스타만 주고, 앞 이벤트에서 2번을 골라야 나온다
    const name = '결사의 각오';
    await page.getByRole('combobox', { name: '챙길 스킬' }).fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('button', { name: '덱에 적용' }).click();
    await page.getByRole('button', { name: /^고를 이벤트 선택지 \d+개$/ }).click();
    await page
      .getByRole('listitem')
      .filter({ hasText: '나카야마 페스타' })
      .getByRole('button', { name: /^선택지 \d/ })
      .click();
    const chosen = page.getByRole('region', { name: '고를 이벤트 선택지' });
    // 추천이 정한 다른 선택지와 섞여도 정한 것이 그대로 보인다
    await expect(chosen.getByText(name)).toBeVisible();
    await expect(chosen.getByText(/^2\. /).first()).toBeVisible();
  });

  test('추천 덱에서 고를 이벤트 선택지를 보이고, 육성 도우미가 읽게 남긴다 @phone', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('button', { name: '고급', exact: true }).click();
    await page.getByText('R·SR도 후보에 넣기').click();
    // 고정하지 않은 추천 카드에도 선택지가 붙는다
    await expect(page.getByRole('list', { name: /^추천 덱 6장/ })).toBeVisible();
    await page.getByRole('button', { name: /^고를 이벤트 선택지 \d+개$/ }).click();
    await page
      .getByRole('button', { name: /^선택지 \d/ })
      .first()
      .click();
    await expect(page.getByRole('region', { name: '고를 이벤트 선택지' })).toBeVisible();
    await expect
      .poll(
        async () =>
          (await storedRecord<{ eventChoices: unknown[] }>(page, 'deck.shown'))?.eventChoices
            .length,
      )
      .toBeGreaterThan(0);
  });

  test('다른 추천 덱의 스킬을 보고 골라 쓰고, 새로고침해도 남으며, 추천으로 되돌린다 @phone', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('button', { name: '고급', exact: true }).click();
    await page.getByText('R·SR도 후보에 넣기').click();
    const options = page.getByRole('radiogroup', { name: '덱 고르기' }).getByRole('radio');
    await expect(options).toHaveCount(4);
    const cards = page.getByRole('list', { name: /^추천 덱/ });
    const names = () =>
      cards
        .getByRole('button')
        .evaluateAll((els) =>
          els.map((el) => el.getAttribute('aria-label')!.replace(/^\d번 |, 스킬.*$/g, '')).sort(),
        );
    const use = page.getByRole('button', { name: '이 덱 쓰기' });
    const mine = page.getByText('직접 고른 덱을 쓰고 있어요');
    const first = await names();
    // 바꿔 보기만 하고 돌아오면 그대로다
    await options.nth(1).click();
    await expect(page.getByText(/^추천 1(보다|과 달리) /)).toBeVisible();
    await page.getByRole('button', { name: /^챙기는 스킬 \d+개$/ }).click();
    await expect(page.getByText('훈련 힌트').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^따로 챙길 스킬/ })).toBeVisible();
    const picked = await names();
    expect(picked).not.toEqual(first);
    await options.first().click();
    expect(await names()).toEqual(first);

    await options.nth(1).click();
    await use.click();
    await expect(mine).toBeVisible();
    await expect(use).toHaveCount(0);
    expect(await names()).toEqual(picked);
    await page.reload();
    await expect(mine).toBeVisible();
    expect(await names()).toEqual(picked);
    // 첫 추천도 그대로 볼 수 있다
    await expect(options.first()).toHaveText(/^추천 1 \d+개$/);
    await page.getByRole('button', { name: '추천 덱으로 되돌리기' }).click();
    await expect(mine).toHaveCount(0);
    expect(await names()).toEqual(first);
  });

  test('첫 화면(390×844)에 제목과 [이 덱 쓰기]가 스크롤 없이 함께 보인다(T30)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('button', { name: '고급', exact: true }).click();
    await page.getByText('R·SR도 후보에 넣기').click();
    await expect(page.getByRole('radio')).toHaveCount(4);
    await page.reload();
    await expect(page.getByRole('radio')).toHaveCount(4);
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
    const use = (await page.getByRole('button', { name: '이 덱 쓰기' }).boundingBox())!;
    const tabs = (await page.locator('.uma-shell-tabs').boundingBox())!;
    expect(use.y + use.height).toBeLessThanOrEqual(tabs.y);
  });

  test('폭 320에서 추천 덱과 스킬 목록을 모두 펴도 가로로 넘치지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('radio').nth(1).click();
    const folds = [
      /^챙기는 스킬/,
      /^고를 이벤트 선택지/,
      /^따로 챙길 스킬/,
      /^추천 1과 다른 스킬/,
      /^덱 점수/,
      '카드별 스킬',
    ];
    for (const name of folds) await page.getByRole('button', { name }).first().click();
    const wide = await page.getByRole('main').evaluate((main) => {
      const right = document.documentElement.clientWidth;
      return [...main.querySelectorAll('*')]
        .filter(
          (el) =>
            el.checkVisibility() && !el.closest('[role=tooltip], [role=tablist], .deck-scroll'),
        )
        .filter((el) => el.getBoundingClientRect().right > right + 1)
        .map((el) => `${el.className || el.tagName}: ${el.textContent!.slice(0, 20)}`);
    });
    expect(wide).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test('육성 도우미가 불러올 수 있게 화면에 보인 6장을 남긴다(D113)', async ({ page }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    // R·SR은 항상 보유라 6장이 찬다
    await page.getByRole('button', { name: '고급', exact: true }).click();
    await page.getByText('R·SR도 후보에 넣기').click();
    const cards = page.getByRole('list', { name: /^추천 덱 6장/ }).locator('img');
    await expect(cards).toHaveCount(6);
    // 육성 도우미는 웹판에 없어 저장한 값으로 확인한다
    const shown = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('src')!));
    await expect
      .poll(async () => (await storedRecord<{ slots: string[] }>(page, 'deck.shown'))?.slots)
      .toEqual(shown.map((src) => /(\d+)\D*$/.exec(src.replace(/\.\w+$/, ''))![1]));
  });

  test('고른 인자작 대상이 이름으로 보이고, 새로고침해도 남으며, 비울 수 있다(D123) @phone', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('combobox', { name: '인자작 대상' }).fill('스틸 인 러브');
    await page
      .getByRole('option', { name: /스틸 인 러브/ })
      .first()
      .click();
    const current = page.getByRole('group', { name: '인자작 대상' });
    await expect(current.getByText(/스틸 인 러브/)).toBeVisible();
    await expect
      .poll(async () => (await storedRecord<{ trainee: string }>(page, 'deck.state'))?.trainee)
      .toBeTruthy();
    await page.reload();
    await expect(current.getByText(/스틸 인 러브/)).toBeVisible();
    await current.getByRole('button', { name: '비우기' }).click();
    await expect(current).toBeHidden();
  });

  test('폰에서도 설명을 읽는다: 못 얻는 이유, 경우의 표시(D63) @phone', async ({
    page,
    isMobile,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    /** 글이 보이고 화면 밖으로 잘리지 않는지 */
    const readable = async (text: RegExp) => {
      const line = page.getByText(text);
      await expect(line).toBeVisible();
      const box = (await line.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    };
    const press = (el: Locator) => (isMobile ? el.tap() : el.click());
    // 공략 이름과 기준은 요약 도움말을 눌러 읽는다
    await press(page.getByRole('button', { name: /^목표 핵심 스킬/ }));
    await expect(page.getByRole('tooltip').filter({ hasText: /‘주자별 공략’의/ })).toBeVisible();

    await press(page.getByRole('button', { name: /^따로 챙길 스킬 [1-9]/ }));
    await readable(/대여 칸 후보예요/);

    await page.getByRole('button', { name: '챙길 스킬로 카드 찾기' }).click();
    const search = page.getByRole('combobox', { name: '챙길 스킬' });
    // 앞은 연속 이벤트가 끊길 수 있고, 뒤는 선택지 자료가 없다. 둘 다 미보유라 적용할 수 없다
    for (const name of ['슈퍼 럭키 세븐', '공회전']) {
      await search.fill(name);
      await page.getByRole('option', { name, exact: true }).click();
    }
    await press(page.getByText('출시된 모든 카드', { exact: true }));
    await readable(/다음 이벤트가 안 나올 수 있어요/);
    await readable(/자료가 없어요/);
    await readable(/대여는 한 장뿐/);
  });

  test('본육성 덱: 카드를 넣으면 획득 가능 스킬 드로어가 열리고 화면 안에 들어온다 @phone', async ({
    page,
    isMobile,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');

    await page.goto('./#/deck');
    await page.getByRole('tab', { name: '본육성 덱' }).click();
    // R 카드는 항상 보유: 유형 필터(근성)로 좁힌 뒤 1번에 넣는다
    await page.getByRole('group', { name: '유형' }).getByRole('button', { name: '근성' }).click();
    const picker = page.getByPlaceholder('서포트 이름').first();
    await picker.fill('스페셜 위크');
    await page.keyboard.press('Enter');
    const open = page.getByRole('button', { name: /얻을 수 있는 스킬 [1-9]/ });
    await expect(open).toBeVisible();
    await open.click();

    const drawer = page.getByRole('dialog', { name: /본육성에서 얻을 수 있는 스킬/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.deck-line').first()).toBeVisible();
    // 드로어가 화면 폭을 넘지 않는다(폰에서는 아래 시트)
    // (열릴 때 미끄러져 들어오므로 자리를 잡을 때까지 기다린다)
    const vw = page.viewportSize()!.width;
    await expect
      .poll(async () => {
        const b = (await drawer.boundingBox())!;
        return b.x >= 0 && b.x + b.width <= vw + 1;
      })
      .toBe(true);
    if (isMobile) expect((await drawer.boundingBox())!.width).toBeGreaterThan(vw * 0.9);

    // 결과 안 검색
    await drawer.getByRole('searchbox', { name: '스킬 검색' }).fill('존재하지않는스킬');
    await expect(drawer.getByText('조건에 맞는 스킬이 없어요')).toBeVisible();

    // ESC: 검색어가 있으면 먼저 지우고(드로어는 그대로), 한 번 더 누르면 드로어가 닫힌다
    await page.keyboard.press('Escape');
    await expect(drawer.getByRole('searchbox', { name: '스킬 검색' })).toHaveValue('');
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  });

  test('추가 후보의 스킬은 이름 길이와 상관없이 늘 같은 자리에서 시작한다(D477)', async ({
    page,
  }) => {
    // 한 단으로 보이는 가장 넓은 폭쯤이라 짧은 이름 옆에는 스킬이 들어갈 자리가 있다
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    await page.getByRole('button', { name: '추가 후보' }).click();
    const lines = page.getByRole('list', { name: '추가 후보' }).getByRole('listitem');
    await expect(lines).not.toHaveCount(0);
    const at = await lines.evaluateAll((all) =>
      all.map((li) => {
        // 단추의 상자가 아니라 글자의 자리로 본다
        const text = document.createRange();
        text.selectNodeContents(li.querySelector('.uma-btn')!);
        const name = text.getBoundingClientRect();
        const skills = li.querySelector('.deck-chips')!.getBoundingClientRect();
        return { x: Math.round(skills.left - name.left), below: skills.top >= name.bottom };
      }),
    );
    expect(new Set(at.map((a) => a.x))).toEqual(new Set([0]));
    expect(at.every((a) => a.below)).toBe(true);
  });

  test('따로 챙길 스킬과 필수 스킬은 이름과 상태가 첫 줄, 주는 카드가 늘 그 아래 줄이다', async ({
    page,
  }) => {
    // 짧은 이름 옆에 카드가 들어갈 자리가 있는 폭
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm40');
    await page.goto('./#/deck/factor');
    await page.getByRole('button', { name: '챙길 스킬로 카드 찾기' }).click();
    const search = page.getByRole('combobox', { name: '챙길 스킬' });
    // 틈새 공략은 아직 나오지 않은 카드만 준다: 누를 수 없는 이름도 같은 자리여야 한다
    for (const name of ['비할 바 없는', '급습', '틈새 공략']) {
      await search.fill(name);
      await page.getByRole('option', { name, exact: true }).click();
    }
    await page.getByRole('button', { name: /^따로 챙길 스킬/ }).click();
    for (const name of ['따로 챙길 스킬', '필수 스킬']) {
      const list = page.getByRole('list', { name });
      await expect(list).toBeVisible();
      const at = await list.getByRole('listitem').evaluateAll((all) =>
        all.flatMap((li) => {
          const [title, names] = li.children;
          if (!names) return [];
          // 단추의 상자가 아니라 글자의 자리로 본다
          const text = document.createRange();
          text.selectNodeContents(names.querySelector('.uma-btn') ?? names);
          const name = text.getBoundingClientRect();
          const skill = title!.querySelector('.uma-strong')!.getBoundingClientRect();
          return [{ x: Math.round(name.left - skill.left), below: name.top >= skill.bottom }];
        }),
      );
      expect(at.length, name).toBeGreaterThan(1);
      expect(new Set(at.map((a) => a.x)), name).toEqual(new Set([0]));
      expect(
        at.every((a) => a.below),
        name,
      ).toBe(true);
    }
  });

  test('본육성에서 얻는 스킬을 빼고 추천하고, 다시 넣거나 끌 수 있다 @phone', async ({ page }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/deck');
    // 본육성 덱이 비었으면 정하러 간다
    await page.getByRole('button', { name: '본육성 덱 정하기' }).click();
    await page.getByPlaceholder('서포트 이름').first().fill('스페셜 위크');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /얻을 수 있는 스킬 [1-9]/ })).toBeVisible();
    await page.getByRole('tab', { name: '인자작 덱' }).click();

    const title = page.getByRole('button', { name: /^본육성에서 얻는 스킬 \d+개$/ });
    const count = async () => Number(/\d+/.exec(await title.innerText())![0]);
    await title.click();
    const before = await count();
    const back = page.getByRole('button', { name: / 다시 넣기$/ });
    await expect(back).toHaveCount(before);
    await back.first().click();
    await expect(back).toHaveCount(before - 1);
    await expect
      .poll(async () => (await storedRecord<{ required: string[] }>(page, 'deck.state'))?.required)
      .toHaveLength(1);

    const skip = page.getByRole('switch', { name: '본육성에서 얻는 스킬 빼기' });
    await skip.click();
    await expect(title).toHaveCount(0);
    await expect
      .poll(async () => (await storedRecord<{ skipMain: boolean }>(page, 'deck.state'))?.skipMain)
      .toBe(false);
    await page.reload();
    await expect(skip).not.toBeChecked();
  });

  test('보유 데이터를 불러오지 못하면 멈추지 않고 원인과 다시 시도를 보여 준다(UIUX #01)', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');

    // [다시 시도]를 누르기 전까지만 보유 데이터(돌파 표)를 막는다. 화면이 보유를 스스로 한 번 더
    // 읽어서, 먼저 풀어 두면 누르기 전에 버튼이 사라질 수 있다(D8)
    await page.route('**/data/limit-break.json', async (route) => {
      const clicked = await page
        .evaluate(() => 'retried' in document.documentElement.dataset)
        .catch(() => false); // 새로고침 중이면 아직 누르기 전이다
      await (clicked ? route.continue() : route.abort());
    });
    await page.goto('./#/deck');
    await page.reload();
    const retry = page.getByRole('button', { name: '다시 시도' });
    await expect(page.getByText('보유한 카드를 불러오지 못했어요')).toBeVisible();
    await page.evaluate(() =>
      document.addEventListener(
        'click',
        () => (document.documentElement.dataset.retried = ''),
        true,
      ),
    );

    // 스스로 다시 읽던 요청이 끝난 뒤 눌러, 그 요청이 아니라 누른 것으로 복구되는지 본다
    await page.waitForLoadState('networkidle');
    await retry.click();
    await expect(page.getByRole('tab', { name: '본육성 덱' })).toBeVisible();
  });
});
