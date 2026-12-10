import { describe, expect, it } from 'vitest';
import { createDataClient, coursesByTrack, findCourse } from '../src';
import { readFromDirectory } from '../src/node';

describe('코스 찾기', async () => {
  const client = createDataClient({ fetchJson: readFromDirectory() });
  const index = await client.load('coursesIndex');

  it('경기장·거리·마장으로 코스 키를 찾는다(한신 잔디 2200 = 10906)', () => {
    expect(findCourse(index, { trackId: '10009', distance: 2200, ground: 1 })?.courseKey).toBe(
      '10906',
    );
    expect(findCourse(index, { trackId: 10009, distance: 2200, ground: 1 })?.courseKey).toBe(
      '10906',
    );
  });

  it('경기장 미확인·없는 거리는 null', () => {
    expect(findCourse(index, { trackId: 0, distance: 2200, ground: 1 })).toBeNull();
    expect(findCourse(index, { trackId: null, distance: 2200, ground: 1 })).toBeNull();
    expect(findCourse(index, { trackId: '10009', distance: 2222, ground: 1 })).toBeNull();
  });

  it('경기장별 목록은 거리순', () => {
    const hanshin = coursesByTrack(index).get('10009')!;
    expect(hanshin.length).toBeGreaterThan(3);
    const lengths = hanshin.map((c) => c.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  });
});
