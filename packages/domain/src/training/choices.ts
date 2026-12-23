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
  return own.map((label, i) =>
    label && similarity(textKey(label), textKey(read[i]!)) >= 0.7 ? label : read[i]!,
  );
}
