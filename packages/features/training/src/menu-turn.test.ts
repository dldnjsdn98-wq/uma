import { describe, expect, it } from 'vitest';
import { menuTurnQueue } from './menu-turn.ts';

describe('눌러 본 훈련을 적을 턴(D240)', () => {
  /** 패널이 턴 글자를 덮은 채 메뉴를 나왔다가 다시 들어가 누른 상태 */
  const pressedLost = () => {
    const q = menuTurnQueue<string>();
    q.left(false);
    q.add('speed');
    expect(q.frame('training-hud', 'hud')).toEqual([]);
    return q;
  };
  it('턴을 알면 프레임이 끝날 때 한 번 내고, 스탯만 덮여도 낸다', () => {
    const q = menuTurnQueue<string>();
    q.add('speed');
    expect(q.frame('training-hud', 'hud')).toEqual(['speed']);
    expect(q.frame('training-hud', null)).toEqual([]);
  });
  it('턴을 모르면 들고 있다가, 걷히거나 새 턴을 읽거나 턴 글자가 보이면 낸다', () => {
    expect(pressedLost().frame('training-hud', null)).toEqual(['speed']);
    const read = pressedLost();
    read.turnRead();
    expect(read.frame('training-hud', 'hud')).toEqual(['speed']);
    // 스탯 자리만 덮은 채 메뉴를 나옴: 새 턴을 읽지 않았으니 같은 턴이다
    const seen = pressedLost();
    seen.left(true);
    expect(seen.frame('training-hud', 'hud')).toEqual(['speed']);
    seen.add('guts');
    expect(seen.frame('training-hud', 'hud')).toEqual(['guts']);
  });
  it('턴을 모른 채 메뉴를 또 나가거나 다른 화면을 보면 버린다', () => {
    const left = pressedLost();
    left.left(false);
    expect(left.frame('training-hud', null)).toEqual([]);
    const trained = pressedLost();
    expect(trained.frame('other', null)).toEqual([]);
    expect(trained.frame('training-hud', null)).toEqual([]);
  });
});
