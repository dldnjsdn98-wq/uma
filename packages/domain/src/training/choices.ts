/** 화면에서 읽은 선택지 글자: 고를 것이 있는 이벤트인지, 어떤 문구를 보일지 */
import type { IndexedEvent } from './catalog.ts';
import type { CurrentEvent } from './session-types.ts';
import { similarity, textKey } from './text.ts';

/** 선택지 글자로 볼 만한지: 두 글자 넘게 이어진 한글이 있고 대부분이 한글이다(배경 그림을 읽은 잡글을 거른다) */
export const isChoiceText = (s: string): boolean => {
  const letters = s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
  const hangul = letters.replace(/[^가-힣]/g, '').length;
  return /[가-힣]{2}/.test(s) && hangul >= letters.length * 0.6;
};

/** 고를 것이 있는 이벤트인지(읽은 글자로). 선택지가 없는 이벤트·훈련 이름은 저장을 권하지 않는다(D114) */
export const hasChoices = (read: readonly string[]): boolean =>
  read.filter(isChoiceText).length >= 2;

/**
 * 보일 선택지 문구. 공통 이벤트는 육성마마다 문구가 다른데 자료에는 한 가지뿐이라 화면에서 읽은 것을 쓴다(D116).
 * 제목이 뚜렷이 맞고 모두 읽었을 때만이고, 자료와 거의 같으면 자료의 것을 쓴다(잘못 읽은 글자를 보이지 않게)
 */
export function choiceLabels(
  event: IndexedEvent,
  current: Pick<CurrentEvent, 'choices' | 'sure'>,
): (string | null)[] {
  const { choices } = event.event;
  const own = choices.map((c) => c.label);
  const read = current.choices;
  if (event.owner.kind !== 'common' || !current.sure) return own;
  if (read.length !== choices.length || !read.every(isChoiceText)) return own;
  // 화면의 순서가 자료와 달라도 그 글자가 화면에 있으면 자료의 것이 맞다
  return own.map((label, i) =>
    label && read.some((x) => similarity(textKey(label), textKey(x)) >= 0.7) ? label : read[i]!,
  );
}

/**
 * 자료의 선택지(배열 순서)가 화면 위에서 몇 번째인지(T26). 엉뚱한 선택지에 표시하지 않게, 읽은 글자로 확인되지 않으면 null이다.
 * 공통 이벤트는 문구가 육성마마다 달라, 이벤트가 확실하고 모두 읽었을 때만 순서를 믿는다
 */
export function choiceOnScreen(
  event: IndexedEvent,
  current: Pick<CurrentEvent, 'choices' | 'sure'>,
  at: number,
): number | null {
  const { choices } = event.event;
  const read = current.choices;
  const label = choices[at]?.label;
  if (label) {
    const near = read.map((x) => similarity(textKey(label), textKey(x)));
    const best = Math.max(0, ...near);
    if (best >= 0.7) {
      // 거의 같은 선택지가 둘이면 어느 것인지 모른다
      const hits = near.flatMap((s, i) => (s === best ? [i] : []));
      if (hits.length !== 1) return null;
      // 문구가 비슷한 다른 선택지를 읽은 것일 수 있다: 읽은 글자에 가장 가까운 문구도 이것이어야 한다
      const text = textKey(read[hits[0]!]!);
      const rival = choices.some(
        (c, i) => i !== at && !!c.label && similarity(textKey(c.label), text) >= best,
      );
      return rival ? null : hits[0]!;
    }
    if (event.owner.kind !== 'common') return null;
  }
  const whole = read.length === choices.length && read.every(isChoiceText);
  return current.sure && whole && at < read.length ? at : null;
}
