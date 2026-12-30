/** GameWith는 자동 수집을 자제해 달라고 안내하므로 출처로 쓰지 않는다(사용자 결정 2026-12-25) */
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { sheetSources } from '../src/future/sheet';
import { GENERATED, SOURCES } from '../src/paths';

const DAY = '2026-12-10';

it('시트를 다시 변환해도 GameWith 링크 대신 사용자 시트를 출처로 적는다', () => {
  const sheet = [{ name: '사용자 시트 「말딸 미래시 계산기」', checkedAt: DAY }];
  expect(sheetSources('https://gamewith.jp/uma-musume/article/show/470398', DAY)).toEqual(sheet);
  expect(sheetSources('https://www.gamewith.net/uma-musume/69682', DAY)).toEqual(sheet);
  const news = 'https://umamusume.jp/news/detail.php?id=1';
  expect(sheetSources(news, DAY)).toEqual([{ name: '시트 출처', url: news }]);
  expect(sheetSources(null, DAY)).toEqual([]);
  expect(sheetSources('메모', DAY)).toEqual([]);
});

it('원본과 생성 데이터에 GameWith 링크가 없다', () => {
  const files = [SOURCES, GENERATED].flatMap((dir) =>
    (fs.readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(dir, f)),
  );
  expect(files.length).toBeGreaterThan(900);
  expect(files.filter((f) => /gamewith/i.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
});
