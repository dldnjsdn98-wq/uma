import { describe, expect, it } from 'vitest';
import type { OcrEngine } from '@uma/vision';
import { cardsNamed, cardTitled, readCards, type CardName } from './card-name.ts';

const card = (id: string, name: string, title: string | null): CardName => ({ id, name, title });
const CARDS = [
  card('1', '젠틸돈나', '[Regina dei fiori]'),
  card('2', '젠틸돈나', null),
  card('3', '메지로 라이언', '[강철의 의지]'),
  card('4', '메지로 브라이트', '[느긋한 봄볕]'),
  card('5', '보드카', '[와일드 톱기어]'),
  card('6', '보드카', '[얼지 않는 아쿠아・비타이]'),
];
const ids = (cards: readonly CardName[]) => cards.map((c) => c.id);
const line = { width: 1, height: 1, data: new Uint8ClampedArray(4) };

/** 부른 순서대로 답하는 글자 인식. Error면 실패한다 */
function engine(...answers: (string | Error)[]) {
  const langs: unknown[] = [];
  const ocr: OcrEngine = {
    recognize: (_, o) => {
      langs.push(o?.lang);
      const text = answers[langs.length - 1]!;
      return text instanceof Error
        ? Promise.reject(text)
        : Promise.resolve({
            text,
            lines: [{ text, confidence: 90, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }],
          });
    },
    dispose: () => Promise.resolve(),
  };
  return { ocr, langs };
}
const read = (ocr: OcrEngine, cards = CARDS, signal?: AbortSignal) =>
  readCards({ title: line, name: line }, cards, ocr, signal);

describe('이름', () => {
  it('띄어쓰기와 한 글자 오인식은 넘기고, 닮은 이름은 섞지 않는다', () => {
    expect(ids(cardsNamed('메지로라이언', CARDS))).toEqual(['3']);
    expect(ids(cardsNamed('메지르 브라이트', CARDS))).toEqual(['4']);
    expect(ids(cardsNamed('메지로', CARDS))).toEqual([]);
    expect(ids(cardsNamed('', CARDS))).toEqual([]);
  });
});

describe('칭호', () => {
  it('가장 잘 맞는 하나만 고르고, 다르거나 못 읽으면 고르지 않는다', () => {
    const vodka = CARDS.slice(4);
    expect(cardTitled(['[와일드 톰기어]'], vodka)?.id).toBe('5');
    expect(cardTitled(['(얼지 않는 아쿠아·비타이'], vodka)?.id).toBe('6');
    expect(cardTitled(['[새 의상]', ''], vodka)).toBeNull();
    expect(cardTitled([], vodka)).toBeNull();
  });
});

describe('후보', () => {
  it('칭호가 맞으면 하나, 못 읽으면 그 이름의 의상을 모두 낸다', async () => {
    expect(await read(engine('보드카', '[와일드 톱기어]').ocr)).toEqual(['5']);
    expect(await read(engine('보드카', '???').ocr)).toEqual(['5', '6']);
  });

  it('영문 칭호는 영어로 읽는다. 영어 데이터를 못 받아도 후보는 낸다', async () => {
    const { ocr, langs } = engine('젠틸돈나', '[Regina det fiori]');
    expect(await read(ocr)).toEqual(['1']);
    expect(langs).toEqual(['kor', 'eng']);
    expect(await read(engine('젠틸돈나', new Error('영어 데이터 없음')).ocr)).toEqual(['1', '2']);
    const stopped = engine('젠틸돈나', new Error('취소')).ocr;
    await expect(read(stopped, CARDS, AbortSignal.abort())).rejects.toThrow('취소');
  });

  it('카드가 하나뿐인데 칭호가 다르거나, 이름을 모르면 비운다', async () => {
    expect(await read(engine('메지로 라이언', '[새 의상]').ocr)).toEqual([]);
    const { ocr, langs } = engine('강건한 귀부인');
    expect(await read(ocr)).toEqual([]);
    expect(langs).toEqual(['kor']);
  });
});
