import { ActionRow, LinkList } from '@uma/ui';
import { m } from './messages.ts';

/** 계산 조건 드로어(랭크·구매 일정·내가 바꾼 항목)를 여는 행. 계획과 기간 수입이 함께 쓴다 */
export function StateRow({ purchases, onOpen }: { purchases: number; onOpen: () => void }) {
  return (
    <div data-testid="future-open-state">
      <LinkList label={m.state.title} plain>
        <ActionRow
          onClick={onOpen}
          description={m.state.contents}
          meta={purchases ? m.purchase.summary(purchases) : undefined}
        >
          {m.state.title}
        </ActionRow>
      </LinkList>
    </div>
  );
}
