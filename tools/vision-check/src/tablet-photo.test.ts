/**
 * 사진 보유 등록을 태블릿 실기기 스크린샷으로 검사한다(D92에서 신고된 화면). 맨 아래 줄은 잘렸고 오른쪽 세 칸은
 * 단추가 덮었다. 카드가 있는 칸마다 맞는 의상이 나오고, 화면에 없는 의상은 나오지 않아야 한다.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { createPhotoMatcher, photoMatchPlan, resizeRgba } from '@uma/vision';
import { loadCvForTest, readTemplatesForTest } from './support.ts';

const FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../fixtures/capture/tablet/tablet_owned_uma_01.jpg',
);
/** 프레임을 보고 확인한 의상(줄 → 칸). null은 단추가 덮은 칸: 못 찾아도 되고 id도 정하지 않는다 */
const CARDS = [
  ['102701', '103501', '105601', '109701', '100701'],
  ['101801', '102401', '103201', '104101', '104501'],
  ['105201', '106001', '106101', '106201', '106601'],
  ['111601', '100101', '100102', '100202', '100401'],
  ['100501', '100601', '100602', '100702', '100801'],
  ['100802', '100901', null, null, null],
];
/** 원본 좌표: 첫 칸 가운데와 칸 간격 */
const FIRST = { x: 306, y: 415 };
const PITCH = { x: 318, y: 384 };

it('태블릿 우마무스메 목록: 보이는 의상을 모두 찾고, 없는 의상은 나오지 않는다', async () => {
  const { data, info } = await sharp(FILE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const plan = photoMatchPlan(info.width, info.height);
  const photo = resizeRgba(
    { width: info.width, height: info.height, data: new Uint8ClampedArray(data) },
    plan.width,
    plan.height,
  );
  const { cv } = await loadCvForTest();
  const { groups } = await createPhotoMatcher(cv).match(photo, readTemplatesForTest('cards'), {
    params: plan.params,
  });
  const found = groups
    .map((g) => ({
      row: Math.round((g.y / plan.scale - FIRST.y) / PITCH.y),
      col: Math.round((g.x / plan.scale - FIRST.x) / PITCH.x),
      id: g.hits[0]!.id,
    }))
    .filter((f) => CARDS[f.row]?.[f.col] !== null)
    .map((f) => `${f.row + 1}줄 ${f.col + 1}칸 ${f.id}`);
  const want = CARDS.flatMap((row, r) =>
    row.flatMap((id, c) => (id ? [`${r + 1}줄 ${c + 1}칸 ${id}`] : [])),
  );
  expect(found.sort()).toEqual(want.sort());
}, 120_000);
