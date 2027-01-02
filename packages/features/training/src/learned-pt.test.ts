/** 스킬 화면의 스킬 Pt에서 기록에 쓸 값 고르기(B13, D503). 기록까지의 흐름은 `state.test.ts`에서 본다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { learnedPtWatch } from './learned-pt.ts';

let link: string;
let watch: ReturnType<typeof learnedPtWatch>;
const read = (pt: number, known: number | null = null) => watch.read(pt, true, known);

beforeEach(() => {
  link = 'a';
  watch = learnedPtWatch(() => link);
  watch.screen('training-hud');
  watch.screen('training-skills');
});

describe('산 뒤의 값', () => {
  it('사기 전보다 작은 값만 쓴다: 사면 반드시 준다', () => {
    read(305);
    read(45);
    watch.learned('1');
    for (const pt of [430, 305]) expect(read(pt), String(pt)).toBeNull();
    expect(read(45)).toBe(45);
    // 마지막으로 읽은 뒤 하나를 풀고 샀으면 남을 값보다 클 수 있다
    expect(read(145)).toBe(145);
    expect(read(430)).toBeNull();
    expect(read(45)).toBeNull();
  });
  it('이어서 사면 그 앞에 남았던 값보다 작아야 한다', () => {
    read(305);
    read(145);
    watch.learned('1');
    read(145);
    read(45);
    watch.learned('2');
    expect(read(200)).toBeNull();
    expect(read(45)).toBe(45);
  });
});

describe('들어오기 전에 오른 값', () => {
  it('들어와 처음 읽은 값만, 지금 기록보다 클 때 쓴다', () => {
    expect(read(430, 305)).toBe(430);
    expect(read(330, 305)).toBeNull();
    expect(read(430, 430)).toBeNull();
    // 더 큰 값이 나오면 처음 값도 믿지 않는다
    expect(read(530, 430)).toBeNull();
    expect(read(430, 305)).toBeNull();
  });
  it('연결이 바뀌면 들어오는 것을 다시 봐야 한다', () => {
    link = 'b';
    expect(read(430, 305)).toBeNull();
    watch.screen('training-event');
    watch.screen('other');
    watch.screen('training-skills');
    expect(read(430, 305)).toBe(430);
  });
});
