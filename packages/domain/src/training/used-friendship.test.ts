/** 우정 훈련을 한 적이 있는지: 데뷔 전의 섬 특훈을 앞세울 때 쓴다. 확실할 때만 있음·없음이다 */
import { describe, expect, it } from 'vitest';
import {
  replay,
  usedFriendship,
  withMenuRead,
  type StatName,
  type TrainingEntry,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const NONE = STATS.map(() => false);
const lit = (stat: StatName) => STATS.map((s) => s === stat);
type Buttons = (boolean | null)[] | undefined;
interface Turn {
  /** 그 턴의 메뉴에서 본 단추. 없으면 메뉴를 못 읽음 */
  buttons?: Buttons;
  /** 그 턴에 한 것 */
  did?: StatName | 'rest';
}
/** 1턴부터 차례로. 마지막 뒤의 턴이 지금이다 */
const state = (turns: Turn[], from = 1) => {
  const log: TrainingEntry[] = [];
  const add = (body: object, key: string) =>
    log.push({ ...body, key, seq: log.length + 1, at: log.length * 1000 } as TrainingEntry);
  let stats = [100, 100, 100, 100, 100];
  let energy = 90;
  [...turns, {}].forEach(({ buttons, did }: Turn, k) => {
    const turn = from + k;
    const dateText = '주니어급 데뷔 이전';
    add(
      {
        kind: 'hud',
        dateText,
        turnsLeft: 12 - turn,
        stats,
        skillPt: 100,
        moodText: '보통',
        energy,
      },
      `h${turn}`,
    );
    if (buttons)
      add(
        {
          kind: 'menu',
          turn,
          reads: [
            {
              selected: 'wit',
              gains: [null, null, null, null, null],
              skillPt: null,
              friendshipButtons: buttons,
            },
          ],
        },
        `menu:${turn}`,
      );
    if (did === 'rest') energy = 100;
    else if (did) {
      stats = stats.map((v, i) => (STATS[i] === did ? v + 20 : v));
      energy -= 15;
    }
  });
  return replay(log);
};
const calm: Turn = { buttons: NONE, did: 'speed' };

describe('우정 훈련을 한 적이 있는지', () => {
  it('모든 턴에 테두리가 없었으면 없다. 첫 두 턴은 못 읽었어도 된다', () => {
    expect(usedFriendship(state([calm, calm, calm, calm]))).toBe(false);
    expect(usedFriendship(state([{ did: 'speed' }, { did: 'speed' }, calm, calm]))).toBe(false);
    expect(usedFriendship(state([calm, calm]))).toBe(false);
  });
  it('뜬 턴에는 무엇을 했는지로 안다', () => {
    const at = (x: Turn) => usedFriendship(state([calm, calm, x, calm]));
    expect(at({ buttons: lit('speed'), did: 'speed' })).toBe(true);
    expect(at({ buttons: lit('power'), did: 'speed' })).toBe(false);
    expect(at({ buttons: lit('power'), did: 'rest' })).toBe(false);
    // 무엇을 했는지 모름
    expect(at({ buttons: lit('power') })).toBeNull();
  });
  it('메뉴를 못 읽은 턴이나 모르는 단추가 있으면 모른다. 쉰 턴은 메뉴를 못 읽었어도 안다', () => {
    const at = (x: Turn) => usedFriendship(state([calm, calm, x, calm]));
    expect(at({ did: 'speed' })).toBeNull();
    expect(at({ buttons: [null, false, false, false, false], did: 'speed' })).toBeNull();
    expect(at({ buttons: [false, null, null, null, null], did: 'speed' })).toBe(false);
    expect(at({ did: 'rest' })).toBe(false);
    // 모르는 턴이 있어도 한 것이 확실하면 있다
    expect(
      usedFriendship(
        state([calm, calm, { did: 'speed' }, { buttons: lit('power'), did: 'power' }, calm]),
      ),
    ).toBe(true);
  });
  it('도중에 이어받은 육성과 턴을 모르는 때는 모른다', () => {
    expect(usedFriendship(state([calm, calm], 5))).toBeNull();
    expect(usedFriendship(replay([]))).toBeNull();
  });
});

it('기록: 한 번 본 테두리는 남고, 못 읽은 단추만 채운다. 달라진 것이 없으면 적지 않는다', () => {
  const read = (friendshipButtons?: (boolean | null)[]) => ({
    selected: 'wit' as const,
    gains: [0, 0, 0, 0, 5],
    skillPt: 3,
    ...(friendshipButtons ? { friendshipButtons } : {}),
  });
  const [a] = withMenuRead([], read([true, null, false, false, false]))!;
  const [b] = withMenuRead([a!], read([false, false, null, false, false]))!;
  expect(b!.friendshipButtons).toEqual([true, false, false, false, false]);
  expect(withMenuRead([b!], read())).toBeNull();
  // 옛 기록과 같은 모양
  expect(withMenuRead([], read())![0]).not.toHaveProperty('friendshipButtons');
});
