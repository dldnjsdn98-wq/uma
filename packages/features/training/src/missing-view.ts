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
  /** 본육성에서도 얻는 스킬(인자작일 때만, T27) */
  fromMain?: true;
}

/** 나중에 챙겨도 되는 줄: 본육성에서 얻는다. 정한 선택지의 스킬은 사용자가 고른 것이라 아니다 */
export const isLater = (x: Pick<MissingHintView, 'fromMain' | 'planned'>): boolean =>
  !!x.fromMain && !x.planned;

export const missingHintViews = (
  list: readonly MissingHint[],
  skillName: (id: string) => string | undefined,
  names: OwnerLabelSource | null,
  /** 본육성에서 얻는 스킬. 추천(TRN-13·15)이 세는 `list`는 그대로 두고 보일 때만 내린다 */
  fromMain: ReadonlySet<string> | null = null,
): MissingHintView[] => {
  const rows = list.map((x): MissingHintView => ({
    name: skillName(x.skillId) ?? x.skillId,
    cards: x.cards.map(
      (c) => (c.kind === 'support' ? names?.support(c.id) : names?.card(c.id)) ?? m.unknownCard,
    ),
    ways: [...(x.training ? ['training' as const] : []), ...(x.event ? ['event' as const] : [])],
    gone: x.gone,
    planned: x.planned,
    important: isImportant(x.grade),
    ...(fromMain?.has(x.skillId) ? { fromMain: true as const } : {}),
  }));
  // 정한 선택지 → 필수·핵심 → 나머지 → 본육성에서 얻음 → 지나감. 묶음 안의 순서는 받은 그대로다
  const rank = (r: MissingHintView) => (r.gone ? 2 : isLater(r) ? 1 : 0);
  return rows.sort((a, b) => rank(a) - rank(b));
};
