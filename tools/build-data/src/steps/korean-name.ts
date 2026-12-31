/** 원본이 localized로 표시한 이름이 정말 한국 서버 이름인지(스킬·인자 공용) */
import { sid } from '../util';

/** 가나·한자. 가운뎃점(・)과 장음 부호(ー)는 문자 체계가 '공용'이라 걸리지 않는다: 한국어 이름에도 쓴다 */
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const HANGUL = /\p{Script=Hangul}/u;

/**
 * 일본어 이름은 한국어 미확인으로 본다. 한글이 없는 이름('Road to Glory')은 한국 서버도 그대로 쓰지만,
 * 한국에 나오지 않은 카드의 것(unreleased)이면 원본이 채워 둔 이름일 뿐이라 미확인이다.
 */
export const isKoreanName = (name: string, unreleased: boolean): boolean =>
  !JAPANESE.test(name) && (HANGUL.test(name) || !unreleased);

interface CardLike {
  id: string;
  skills: Record<string, readonly string[]>;
  dates: { krDate: string | null };
}

/** 가진 카드(계승 포함)가 모두 한국 미출시인 스킬. 카드에 딸리지 않은 스킬은 넣지 않는다 */
export function unreleasedCardSkills(cards: readonly CardLike[], inheritedSrc: any): Set<string> {
  const released = new Set(cards.filter((c) => c.dates.krDate).map((c) => c.id));
  const owners: [skill: string, card: string][] = [
    ...cards.flatMap((c) =>
      Object.values(c.skills).flatMap((ids) => ids.map((id): [string, string] => [id, c.id])),
    ),
    ...inheritedSrc.skills.flatMap((s: any) =>
      (s.cards ?? []).map((c: unknown): [string, string] => [sid(s.id), sid(c)]),
    ),
  ];
  const available = new Set(owners.filter(([, c]) => released.has(c)).map(([s]) => s));
  return new Set(owners.map(([s]) => s).filter((s) => !available.has(s)));
}
