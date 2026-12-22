import { describe, expect, it } from 'vitest';
import { placeBubble } from './place-bubble.ts';

const VIEW = { width: 390, height: 740 };
const SIZE = { width: 260, height: 60 };
/** 가운데가 (x, y)인 18px 아이콘 */
const at = (x: number, y: number) => ({ left: x - 9, right: x + 9, top: y - 9, bottom: y + 9 });

describe('placeBubble', () => {
  it('자리가 넉넉하면 대상 가운데의 원하는 쪽', () => {
    expect(placeBubble(at(195, 300), SIZE, VIEW, 'top')).toEqual({ left: 65, top: 225 });
    expect(placeBubble(at(195, 300), SIZE, VIEW, 'bottom')).toEqual({ left: 65, top: 315 });
  });

  it('왼쪽·오른쪽 끝에서는 화면 안으로 옮긴다', () => {
    expect(placeBubble(at(40, 300), SIZE, VIEW, 'top').left).toBe(8);
    expect(placeBubble(at(370, 300), SIZE, VIEW, 'top').left).toBe(390 - 260 - 8);
  });

  it('원하는 쪽에 자리가 없으면 반대쪽에 연다', () => {
    expect(placeBubble(at(195, 40), SIZE, VIEW, 'top').top).toBe(55);
    expect(placeBubble(at(195, 720), SIZE, VIEW, 'bottom').top).toBe(645);
  });

  it('위아래 모두 모자라면 넓은 쪽에 두고, 그래도 화면을 넘지 않는다', () => {
    const low = { width: 390, height: 120 }; // 안드로이드 패널처럼 낮은 창
    expect(placeBubble(at(195, 50), SIZE, low, 'top').top).toBe(52); // 아래가 넓다: 65를 화면 안으로
    expect(placeBubble(at(195, 70), SIZE, low, 'bottom').top).toBe(8); // 위가 넓다: -5를 화면 안으로
  });

  it('화면보다 크면 글의 시작을 보인다', () => {
    expect(
      placeBubble(at(50, 50), { width: 260, height: 200 }, { width: 200, height: 100 }, 'top'),
    ).toEqual({ left: 8, top: 8 });
  });
});
