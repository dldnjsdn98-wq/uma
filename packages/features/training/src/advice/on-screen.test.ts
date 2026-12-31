import { describe, expect, it } from 'vitest';
import { onScreenDiag } from './advice-diag.ts';
import { cutName, NOTHING, placeAdvice, type AdviceSpots, type ShownAdvice } from './on-screen.ts';

const spot = (x: number): AdviceSpots['spots'][number] => ({
  rect: [x, 0.8, 0.1, 0.1],
  tag: [x, 0.78, 0.1, 0.02],
});
const menu: AdviceSpots = {
  key: 'c:m1',
  screen: 'menu',
  spots: [spot(0), spot(0.2), null, spot(0.6), spot(0.8)],
  avoid: [[0, 0, 1, 0.1]],
};
const event: AdviceSpots = { ...menu, key: 'c:e1', screen: 'event', spots: [spot(0), spot(0.2)] };
const training = (at: number): ShownAdvice => ({
  label: '추천',
  name: '근성',
  id: 'guts',
  target: { screen: 'menu', at },
});
const choice = (key: string): ShownAdvice => ({
  label: '덱에서 정함',
  name: '좋아요',
  id: 'planned',
  target: { screen: 'event', at: 1, key },
});

describe('추천을 게임 화면 위 어디에 보일지(T26)', () => {
  it('추천이 없으면 아무것도 없다', () => {
    expect(placeAdvice(null, menu)).toBe(NOTHING);
  });

  it('훈련 메뉴에서는 그 단추에, 이벤트에서는 그 선택지에 두른다', () => {
    expect(placeAdvice(training(3), menu)).toMatchObject({
      outline: {
        rect: { x: 0.6, y: 0.8, w: 0.1, h: 0.1 },
        tag: { x: 0.6, y: 0.78, w: 0.1, h: 0.02 },
        tone: 'advice',
        label: '추천',
      },
      spot: 'menu:4',
    });
    expect(placeAdvice(choice('c:e1'), event)).toMatchObject({
      outline: { rect: { x: 0.2 }, label: '덱에서 정함' },
      spot: 'event:2',
    });
  });

  it('자리를 모르거나, 다른 화면이거나, 다른 이벤트의 자리면 한 줄뿐이다', () => {
    const line = { outline: null, line: { text: '추천: 근성', avoid: menu.avoid }, spot: null };
    expect(placeAdvice(training(2), menu)).toMatchObject(line);
    expect(placeAdvice(training(3), event)).toMatchObject(line);
    expect(placeAdvice(training(3), { ...menu, screen: null })).toMatchObject(line);
    expect(placeAdvice(training(3), null)).toMatchObject({
      outline: null,
      line: { text: '추천: 근성', avoid: [] },
    });
    expect(placeAdvice(choice('c:e2'), event).outline).toBeNull();
    expect(placeAdvice(choice('c:e1'), { ...event, spots: [spot(0)] }).outline).toBeNull();
  });

  it('되도록 피할 자리(soft)가 있으면 한 줄에 함께 넘긴다(D393)', () => {
    const soft: AdviceSpots['soft'] = [[0.1, 0.7, 0.2, 0.05]];
    expect(placeAdvice(training(3), { ...menu, screen: null, soft }).line).toMatchObject({ soft });
    expect(placeAdvice(training(3), menu).line).not.toHaveProperty('soft');
    expect(placeAdvice(training(3), { ...menu, soft: [] }).line).not.toHaveProperty('soft');
  });

  it('긴 선택지는 줄인다', () => {
    expect(cutName('가'.repeat(14))).toHaveLength(14);
    expect(cutName('가'.repeat(15))).toBe(`${'가'.repeat(13)}…`);
  });

  it('진단 줄에는 종류와 번호만 적는다', () => {
    expect(onScreenDiag({ outline: 'menu:4', id: 'guts' })).toBe(
      'UmaCapture onscreen outline=menu:4 pick=guts',
    );
    expect(onScreenDiag({ line: 'nospot', id: 'rest' })).toBe(
      'UmaCapture onscreen line=nospot pick=rest',
    );
    expect(onScreenDiag(null)).toBe('UmaCapture onscreen none');
  });
});
