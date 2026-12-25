/** 못 받은 힌트(TRN-14)의 표시용 값. 오버레이와 버블이 쓴다(직렬화 가능). 순수 계산 */
import type { MissingHint } from '@uma/domain/training';
import { m } from './messages.ts';
import { isImportant, type OwnerLabelSource } from './model.ts';

export interface MissingHintView {
  name: string;
  /** 주는 카드 이름 */
  cards: string[];
  /** 받을 길. 모르면 빈 목록 */
  ways: ('training' | 'event')[];
  /** 이벤트로만 얻는데 모두 지나감 */
  gone: boolean;
  /** 덱에서 정한 선택지의 스킬 */
  planned: boolean;
  important: boolean;
}

export const missingHintViews = (
  list: readonly MissingHint[],
  skillName: (id: string) => string | undefined,
  names: OwnerLabelSource | null,
): MissingHintView[] =>
  list.map((x) => ({
    name: skillName(x.skillId) ?? x.skillId,
    cards: x.cards.map(
      (c) => (c.kind === 'support' ? names?.support(c.id) : names?.card(c.id)) ?? m.unknownCard,
    ),
    ways: [...(x.training ? ['training' as const] : []), ...(x.event ? ['event' as const] : [])],
    gone: x.gone,
    planned: x.planned,
    important: isImportant(x.grade),
  }));
