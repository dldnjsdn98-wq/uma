/**
 * 머리의 칭호와 이름 → 육성 우마무스메 후보(RUN-01). 순수 함수다.
 * 이름이 확실해야 후보를 내고, 같은 이름의 의상은 칭호로 가른다. 가르지 못하면 후보를 모두 돌려준다.
 */
import { editDistance } from '@uma/domain/factors';
import type { OcrEngine, OcrLang, RgbaImage } from '@uma/vision';

export interface CardName {
  id: string;
  name: string;
  /** 한국어 칭호. 모르면 null */
  title: string | null;
}

/** 이름으로 인정하는 비슷함. 서로 가장 닮은 두 이름(메지로 라이언, 메지로 브라이트)이 0.71이다 */
const NAME_MIN = 0.75;
/** 칭호로 인정하는 비슷함과 2위와의 차이. 같은 이름의 칭호끼리는 0.4를 넘지 않는다 */
const TITLE_MIN = 0.6;
const TITLE_MARGIN = 0.15;

/** 견줄 글자: 공백·기호·악센트를 떼고 소문자로 */
const key = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

const similarity = (a: string, b: string) =>
  a && b ? 1 - editDistance(a, b) / Math.max(a.length, b.length) : 0;

/** 읽은 이름의 카드들. 비슷한 이름이 없거나 둘이 똑같이 비슷하면 비운다 */
export function cardsNamed(text: string, cards: readonly CardName[]): CardName[] {
  const read = key(text);
  const score = new Map<string, number>();
  for (const { name } of cards) if (!score.has(name)) score.set(name, similarity(read, key(name)));
  const [best, second] = [...score].sort((a, b) => b[1] - a[1]);
  if (!best || best[1] < NAME_MIN || second?.[1] === best[1]) return [];
  return cards.filter((c) => c.name === best[0]);
}

/** 칭호로 고른 카드. 읽은 글자(언어마다 하나) 가운데 가장 잘 맞는 것으로 견준다 */
export function cardTitled(texts: readonly string[], cards: readonly CardName[]): CardName | null {
  const reads = texts.map(key);
  const [best, second] = cards
    .flatMap((card) => {
      const title = card.title && key(card.title);
      return title ? [{ card, s: Math.max(0, ...reads.map((r) => similarity(r, title))) }] : [];
    })
    .sort((a, b) => b.s - a.s);
  if (!best || best.s < TITLE_MIN || best.s - (second?.s ?? 0) < TITLE_MARGIN) return null;
  return best.card;
}

/** 칭호를 읽을 언어. 의상 칭호는 한국어이거나 영문 그대로다 */
const titleLangs = (cards: readonly CardName[]): OcrLang[] => {
  const some = (pattern: RegExp) => cards.some((c) => c.title && pattern.test(c.title));
  return [
    ...(some(/[가-힣]/) ? (['kor'] as const) : []),
    ...(some(/[A-Za-z]{3}/) ? (['eng'] as const) : []),
  ];
};

/**
 * 머리에서 카드 후보를 찾는다. 하나면 칭호까지 맞았거나 그 이름의 유일한 카드(칭호를 모름)다.
 * 이름이 확실하지 않거나, 카드가 하나인데 칭호가 다르면(자료에 없는 의상일 수 있다) 비운다
 */
export async function readCards(
  plate: { name: RgbaImage; title: RgbaImage },
  cards: readonly CardName[],
  ocr: OcrEngine,
  signal?: AbortSignal,
): Promise<string[]> {
  const read = async (img: RgbaImage, lang: OcrLang) => {
    const { lines } = await ocr.recognize(img, { psm: 7, lang, ...(signal ? { signal } : {}) });
    return lines.map((l) => l.text).join(' ');
  };
  const named = cardsNamed(await read(plate.name, 'kor'), cards);
  const titles: string[] = [];
  for (const lang of titleLangs(named)) {
    try {
      titles.push(await read(plate.title, lang));
    } catch (e) {
      // 영어 데이터를 못 받아도 후보는 낼 수 있다
      if (signal?.aborted) throw e;
    }
    const hit = cardTitled(titles, named);
    if (hit) return [hit.id];
  }
  if (named.length === 1 && named[0]!.title) return [];
  return named.map((c) => c.id);
}
