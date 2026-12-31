// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, expect, it, vi } from 'vitest';
import type { CatalogView } from '@uma/data';
import { CardOffer } from './CardOffer.tsx';

afterEach(cleanup);

const catalog = {
  card: (id: string) =>
    ({
      a: { display: { title: '[가]', name: '보드카' } },
      b: { display: { title: '[나]', name: '보드카' } },
    })[id],
} as unknown as CatalogView;

function show(cardIds: string[], current: string | null) {
  const onCard = vi.fn();
  render(<CardOffer cardIds={cardIds} current={current} catalog={catalog} onCard={onCard} />);
  return onCard;
}
const buttons = () => screen.queryAllByRole('button').map((b) => b.getAttribute('aria-label'));

it('하나면 [넣기], 다른 카드를 골랐으면 [바꾸기]로 묻고 누를 때만 넘긴다', () => {
  const onCard = show(['a'], null);
  expect(buttons()).toEqual(['[가] 보드카 넣기']);
  expect(onCard).not.toHaveBeenCalled();
  cleanup();
  const change = show(['a'], 'z');
  fireEvent.click(screen.getByRole('button', { name: '[가] 보드카 바꾸기' }));
  expect(change).toHaveBeenCalledWith('a');
});

it('값을 아직 안 넣었으면 [값만 넣기]도 준다. 후보가 여럿이어도 같다', () => {
  for (const ids of [['a'], ['a', 'b']]) {
    const onValuesOnly = vi.fn();
    render(
      <CardOffer
        cardIds={ids}
        current="z"
        catalog={catalog}
        onCard={vi.fn()}
        onValuesOnly={onValuesOnly}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '값만 넣기' }));
    expect(onValuesOnly).toHaveBeenCalledOnce();
    cleanup();
  }
});

it('여럿이면 모두 보여 주고 고른 것을 넘긴다', () => {
  const onCard = show(['a', 'b'], null);
  expect(buttons()).toEqual(['[가] 보드카 넣기', '[나] 보드카 넣기']);
  fireEvent.click(screen.getByRole('button', { name: '[나] 보드카 넣기' }));
  expect(onCard).toHaveBeenCalledWith('b');
});

it('이미 고른 카드가 후보에 있거나 못 찾았으면 묻지 않는다', () => {
  show(['a', 'b'], 'b');
  show([], null);
  expect(buttons()).toEqual([]);
});
