import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import { fullBonds, openBonds, type TrainingMenuRead } from './index.ts';

const CARDS: Record<string, { name: string; type: string }> = {
  a: { name: '스피드 하나', type: 'speed' },
  b: { name: '스피드 둘', type: 'speed' },
  c: { name: '파워', type: 'power' },
  d: { name: '친구', type: 'friend' },
};
const support = (id: string) => CARDS[id];
const face = (
  type: TrainingPartner['type'],
  band: TrainingPartner['band'],
  over: Partial<TrainingPartner> = {},
): TrainingPartner => ({ type, band, bond: band ? 50 : null, hint: false, ...over });
const menu = (selected: TrainingMenuRead['selected'], ...partners: TrainingPartner[]) =>
  ({
    selected,
    gains: [null, null, null, null, null],
    skillPt: null,
    failRate: null,
    partners,
  }) as TrainingMenuRead;
const full = (menus: TrainingMenuRead[], deck: (string | null)[] = ['a', 'b', 'c', 'd']) =>
  fullBonds(menus, deck, support);

describe('우정이 충분한 카드', () => {
  it('주황 이상이면 충분하고, 친구 카드는 초록이면 충분하다. 못 읽은 게이지는 모른다', () => {
    expect(full([menu('speed', face('power', 'orange'))])).toEqual(['c']);
    expect(full([menu('speed', face('power', 'max'), face('friend', 'green'))])).toEqual([
      'c',
      'd',
    ]);
    expect(full([menu('speed', face('power', 'green'), face('friend', 'blue'))])).toEqual([]);
    expect(full([menu('speed', face('power', null))])).toEqual([]);
    // 우정 훈련이 켜졌으면 색과 관계없이 충분하다
    expect(full([menu('power', face('power', 'blue', { friendship: true }))])).toEqual(['c']);
  });

  it('같은 유형이 여럿이면 모두 나왔고 모두 충분할 때만 안다', () => {
    expect(full([menu('speed', face('speed', 'orange'))])).toEqual([]);
    const both = [menu('speed', face('speed', 'orange')), menu('wit', face('speed', 'max'))];
    expect(full(both)).toEqual(['a', 'b']);
    expect(full([both[0]!, menu('wit', face('speed', 'blue'))])).toEqual([]);
  });

  it('덱에 모르는 카드가 있으면 알 수 없고, 덱에 없는 인물은 세지 않는다', () => {
    expect(full([menu('speed', face('power', 'orange'))], ['c', null])).toEqual([]);
    expect(full([menu('speed', face('none', 'max'))])).toEqual([]);
  });
});

it('우정을 더 쌓을 이름: 클래식 6월까지만, 시기를 모르면 보지 않는다', () => {
  const open = (turn: number | null) =>
    openBonds({ deck: ['a', 'c', null], support, turn, full: new Set(['c']) });
  expect(open(36)).toEqual(new Set(['스피드 하나']));
  for (const turn of [37, 0, null]) expect(open(turn)).toBeNull();
});
