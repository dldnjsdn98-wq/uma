/** 다른 우마무스메의 스킬 화면을 지금 기록에 적지 않기(D375). 이름과 고유 스킬은 실제 자료로 본다 */
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import type { TrainingRecognitionEvent } from '@uma/schema/capture';

vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  const { buildSkillDictionary } = await import('@uma/domain/training');
  const read = (p: string) =>
    JSON.parse(readFileSync(new URL(`../../../data/generated/${p}`, import.meta.url), 'utf8'))
      .items;
  return {
    skills: signal(buildSkillDictionary(read('skills/index.json'))),
    catalog: signal({ cards: read('cards.json') }),
  };
});
import { otherRunner, skillOwnerWatch } from './skill-owner.ts';

/** 스틸 인 러브 [진홍빛 염원의 서의] */
const STILL = '109701';
type Line = [name: string, cost: number | 'done' | null];
let log: string[];
let now: { session: string | null; trainee: string | null; link: string };
let watch: ReturnType<typeof skillOwnerWatch<string>>;
let visit = 0;

/** 화면 한 장: 위에서부터 보이는 줄을 읽고 프레임을 끝낸다 */
function frame(lines: Line[], from = 0) {
  const at = 0;
  const key = (i: number) => `k${visit}:${from + i}`;
  const rows = lines.map(([name], i) => ({ key: key(i), rect: [0, 0, 1, 1], name, sure: true }));
  watch.rows({
    type: 'training-skill-rows',
    at,
    moving: false,
    rows,
  } as unknown as Extract<TrainingRecognitionEvent, { type: 'training-skill-rows' }>);
  lines.forEach(([name, cost], i) => {
    const done = cost === 'done';
    const e = {
      type: 'training-skill' as const,
      at,
      key: key(i),
      name,
      hintLv: done ? null : 1,
      cost: done ? null : cost,
      ...(done ? { acquired: true } : {}),
      raw: [],
    };
    watch.skill(e, name);
  });
  watch.frame();
}

beforeEach(() => {
  visit++;
  log = [];
  now = { session: 'a', trainee: STILL, link: '1' };
  watch = skillOwnerWatch<string>({
    now: () => now,
    write: (x) => void log.push(x),
    retract: (xs) => void (log = log.filter((x) => !xs.includes(x))),
  });
});

const HINTS: Line[] = [
  ['직활강', 180],
  ['정면 승부', 160],
];

it('다른 우마무스메의 고유 스킬이 맨 위면 하나도 적지 않는다(사쿠라 치요노 오, APK 148)', () => {
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(log).toEqual([]);
  expect(otherRunner.value).toBe(true);
  // 아래로 내려도 같은 화면이다
  frame([['뒷심', 170]], 5);
  expect(log).toEqual([]);
  // 육성 메인을 읽은 뒤의 스킬 화면은 다시 본다
  watch.left();
  visit++;
  frame([['스칼렛 릴리의 고양', 'done'], ...HINTS]);
  expect(log).toHaveLength(3);
  expect(otherRunner.value).toBe(false);
});

it('이 육성마의 화면이면 산 계승 고유가 맨 위로 와도 그대로 적는다', () => {
  frame([['스칼렛 릴리의 고양', 'done'], ['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS], 1);
  expect(otherRunner.value).toBe(false);
  expect(log).toHaveLength(7);
});

it('산 계승 고유는 맨 아래에 모인다: 아래에 살 수 있는 줄이 없으면 근거로 쓰지 않는다', () => {
  frame([
    ['동경은 벚꽃을 넘는다!', 'done'],
    ['직활강', 'done'],
  ]);
  expect(log).toHaveLength(2);
  expect(otherRunner.value).toBe(false);
});

it('이 육성마의 고유와 이름이 같아도, 살 수 있는 줄이 안 보이면 산 계승 고유일 수 있어 본인으로 정하지 않는다', () => {
  const bottom: Line[] = [
    ['스칼렛 릴리의 고양', 'done'],
    ['직활강', 'done'],
  ];
  frame(bottom, 5);
  expect(log).toHaveLength(2);
  expect(watch.unpicked()).toBe(false);
  // 위로 올려 남의 고유 스킬을 보면 적은 것을 뺀다
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(true);
  expect(log).toEqual([]);
  // 이 육성마의 화면이면 맨 위로 올렸을 때 확인된다
  watch.left();
  visit++;
  frame(bottom, 5);
  frame([['스칼렛 릴리의 고양', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(false);
  expect(watch.unpicked()).toBe(true);
});

it('단서가 없으면 전처럼 적고, 뒤에 남의 화면으로 밝혀지면 이 화면에서 적은 것만 뺀다', () => {
  log = ['앞서 받은 힌트'];
  frame(HINTS, 3);
  expect(log).toHaveLength(3);
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(log).toEqual(['앞서 받은 힌트']);
});

it('육성마를 모르거나 이름이 흐리면 막지 않고, 기록을 바꾸면 처음부터 본다', () => {
  now = { ...now, session: 'a', trainee: null };
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(log).toHaveLength(3);
  now = { ...now, session: 'b', trainee: STILL };
  frame([['동겅 벗꼿 넘', 'done'], ...HINTS]);
  expect(log).toHaveLength(6);
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(true);
  now = { ...now, session: 'c', trainee: '106901' };
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(false);
});

it('다른 화면에서 기록을 바꾸면 스킬 화면을 다시 보기 전에도 풀린다(D406)', () => {
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(true);
  // 스킬 화면을 나가며 줄이 하나도 안 잡힌 프레임
  frame([]);
  expect(otherRunner.value).toBe(true);
  now = { ...now, session: 'b', trainee: STILL };
  watch.frame();
  expect(otherRunner.value).toBe(false);
});

it('연결이 바뀌면 처음부터 다시 본다. 앞 연결에서 적은 것은 빼지 않는다', () => {
  frame(HINTS, 3);
  now = { ...now, link: '2' };
  visit++;
  frame([['동경은 벚꽃을 넘는다!', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(true);
  expect(log).toHaveLength(2);
  now = { ...now, link: '3' };
  visit++;
  frame([['스칼렛 릴리의 고양', 'done'], ...HINTS]);
  expect(otherRunner.value).toBe(false);
  expect(log).toHaveLength(5);
});
