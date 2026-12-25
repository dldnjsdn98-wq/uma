/**
 * 사전에서 못 찾은 이름을 자모로 한 번 더 찾는다(D193). '톰 러녀' → 톱 러너. 순수 함수다.
 * 짧은 이름이 다른 이름에 붙는 것이 더 나쁘므로, 충분히 가깝고 2등과 분명히 갈릴 때만 답한다.
 * 확정하지 않고 '비슷한 스킬'로만 쓴다
 */
import { editDistance } from '@uma/domain/factors';

/** 틀린 자모가 이름 전체 자모의 이만큼까지 */
const MAX_WRONG = 0.3;
/** 2등은 1등보다 이만큼 더 멀고, 거리가 이 배수 이상이어야 한다 */
const MARGIN = 2;

/** 견줄 글자: 띄어쓰기와 문장부호를 떼고 등급 기호는 남긴다 */
const lettersOf = (text: string): string[] => [
  ...text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}○◎×]/gu, ''),
];
const jamoOf = (letters: readonly string[]) => letters.join('').normalize('NFD');

/** 한글 한 글자의 [첫소리, 가운뎃소리, 끝소리] */
function syllable(letter: string): [number, number, number] | null {
  const code = letter.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return null;
  return [Math.floor(code / 588), Math.floor((code % 588) / 28), code % 28];
}

/** 글자마다 자모 하나까지만 다를 때 다른 자모의 수. 글자 수가 다르거나 한 글자가 더 다르면 null */
function wrongJamo(a: readonly string[], b: readonly string[]): number | null {
  if (a.length !== b.length) return null;
  let wrong = 0;
  for (const [i, letter] of a.entries()) {
    if (letter === b[i]) continue;
    const x = syllable(letter);
    const y = syllable(b[i]!);
    if (!x || !y || x.filter((v, k) => v !== y[k]).length > 1) return null;
    wrong++;
  }
  return wrong;
}

export interface JamoNames {
  /** 자모로 분명히 가장 가까운 이름. 없으면 null */
  nearest(text: string): string | null;
}

export function buildJamoNames(names: Iterable<string>): JamoNames {
  const entries = [...new Set(names)].map((name) => {
    const letters = lettersOf(name);
    return { name, letters, jamo: jamoOf(letters) };
  });
  return {
    nearest(text) {
      const letters = lettersOf(text);
      const jamo = jamoOf(letters);
      let best: { name: string; jamo: string; wrong: number } | null = null;
      for (const e of entries) {
        const wrong = wrongJamo(letters, e.letters);
        if (wrong == null || wrong > e.jamo.length * MAX_WRONG) continue;
        if (!best || wrong < best.wrong) best = { name: e.name, jamo: e.jamo, wrong };
      }
      if (!best) return null;
      const { jamo: own, name, wrong } = best;
      const clear = Math.max(wrong + MARGIN, wrong * MARGIN);
      const rival = entries.some(
        (e) =>
          e.jamo !== own &&
          Math.abs(e.jamo.length - jamo.length) < clear &&
          editDistance(jamo, e.jamo) < clear,
      );
      return rival ? null : name;
    },
  };
}
