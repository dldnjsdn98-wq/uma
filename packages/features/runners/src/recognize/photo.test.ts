import { expect, it } from 'vitest';
import type { OcrEngine } from '@uma/vision';
import { readList, readPhoto } from './photo.ts';

const names = {
  names: { byId: () => undefined, match: () => null },
  index: { byId: () => undefined, all: [] },
  uniqueIds: [],
};
const blank = { width: 300, height: 200, data: new Uint8ClampedArray(300 * 200 * 4).fill(255) };
const engine = (confidence: number): OcrEngine => ({
  recognize: () =>
    Promise.resolve({
      text: '',
      lines: [{ text: '모르는 이름', confidence, bbox: { x0: 10, y0: 10, x1: 120, y1: 34 } }],
    }),
  dispose: () => Promise.resolve(),
});

it('못 찾은 줄은 흐릿하게 읽은 것만 버린다. 확신도를 모르면(-1) 알린다', async () => {
  const unknown = async (c: number) =>
    (await readPhoto(blank, { ocr: engine(c), names })).skills.unknown;
  expect(await unknown(95)).toEqual(['모르는 이름']);
  expect(await unknown(-1)).toEqual(['모르는 이름']);
  expect(await unknown(30)).toEqual([]);
});

it('영문 이름 읽기가 실패해도 한국어로 읽은 것은 남는다. 취소는 그대로 던진다', async () => {
  const lines = [
    { text: 'Zz Qq', confidence: 95, bbox: { x0: 10, y0: 50, x1: 120, y1: 74 } },
    { text: '모르는 이름', confidence: 95, bbox: { x0: 10, y0: 10, x1: 120, y1: 34 } },
  ];
  const ocr: OcrEngine = {
    recognize: (_, o) =>
      o?.lang === 'eng'
        ? Promise.reject(new Error('영어 데이터 없음'))
        : Promise.resolve({ text: '', lines: o?.psm === 7 ? [] : lines }),
    dispose: () => Promise.resolve(),
  };
  // 스킬 탭: 스탯 표가 있는 실기기 그림 대신 목록만 읽는 함수를 부른다
  const read = (signal?: AbortSignal) =>
    readList(blank, 200, ocr, names, signal).then((r) => r?.unknown);
  expect(await read()).toContain('모르는 이름');
  await expect(read(AbortSignal.abort())).rejects.toThrow('영어 데이터 없음');
});
