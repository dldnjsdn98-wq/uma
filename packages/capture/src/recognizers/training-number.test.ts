/** 육성 HUD 숫자 칸(D86·D107): 이상한 값은 다시 읽어 확인하고, 같은 그림을 끝없이 다시 읽지 않는다 */
import { describe, expect, it } from 'vitest';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { createNumberReader, PT_RULE, STAT_RULE, TURNS_RULE } from './training-number.ts';

const rect = { x: 0, y: 0, width: 64, height: 16 };
const frame = { info: { id: 1 } } as unknown as AnalyzedFrame;

/** 숫자로 보이는 덩어리가 없는 줄무늬 그림이라 늘 글자 인식으로 넘어간다. shade가 다르면 다른 그림 */
function setup(name: string, rule = STAT_RULE) {
  const numbers = createNumberReader();
  let shade = 0;
  let answers: string[] = [];
  let reads = 0;
  const ctx = {
    analyzer: {
      crop: async () => {
        const data = new Uint8ClampedArray(64 * 16 * 4);
        for (let i = 0; i < 64 * 16; i++) data.fill((i >> 2) % 2 ? 255 : shade, i * 4, i * 4 + 4);
        return { width: 64, height: 16, data };
      },
    },
    ocr: {
      recognize: async () => {
        reads++;
        const text = answers.length > 1 ? answers.shift()! : answers[0]!;
        return { text, lines: [{ text, confidence: 90 }] };
      },
    },
    signal: new AbortController().signal,
  } as unknown as RecognizerContext;
  return {
    /** 새 그림을 띄운다. texts는 읽을 때마다 차례로 나오는 글자(마지막 것은 되풀이) */
    show(...texts: string[]) {
      shade = (shade + 40) % 200;
      answers = texts;
      reads = 0;
    },
    read: async () => (await numbers.read(frame, ctx, name, rect, rule)).value,
    agree: () => numbers.last(name).agree,
    reads: () => reads,
  };
}

describe('숫자 칸 읽기', () => {
  it('보통 값은 바로 낸다', async () => {
    const t = setup('stat2');
    t.show('164');
    expect(await t.read()).toBe(164);
    t.show('188');
    expect(await t.read()).toBe(188);
  });

  it.each([
    ['자릿수를 잃음', STAT_RULE, '191', '16'],
    ['테두리가 숫자로 붙음', STAT_RULE, '83', '838'],
    ['Pt 자릿수를 잃음', PT_RULE, '190', '6'],
    ['남은 턴이 늘어남', TURNS_RULE, '4', '44'],
    ['남은 턴의 앞 숫자가 잘림', TURNS_RULE, '10', '0'],
  ])('%s: 한 번 잘못 읽은 값은 내지 않고, 같은 화면에서 다시 읽는다', async (_, rule, ok, bad) => {
    const t = setup('cell', rule);
    t.show(ok);
    await t.read();
    t.show(bad, ok);
    expect(await t.read()).toBe(Number(ok));
    expect(await t.read()).toBe(Number(ok));
    expect(await t.read()).toBe(Number(ok));
  });

  it('첫 값을 잘못 읽었어도 같은 화면에서 고친다', async () => {
    const t = setup('stat2');
    t.show('16', '191');
    expect(await t.read()).toBe(16);
    await t.read();
    expect(await t.read()).toBe(191);
  });

  it('크게 달라진 값도 다시 읽어 같으면 받아들인다(스킬을 사서 Pt가 준 경우)', async () => {
    const t = setup('pt', PT_RULE);
    t.show('401');
    await t.read();
    t.show('35');
    expect(await t.read()).toBe(401);
    expect(await t.read()).toBe(35);
  });

  it('멈춘 화면에서도 따로 읽은 횟수가 2까지 차고, 더 읽지 않는다', async () => {
    const t = setup('pt', PT_RULE);
    // 앞의 값을 모르는 첫 읽기도 확인까지 마친다(기록에는 더 큰 앞의 값이 있을 수 있다)
    t.show('100');
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      await t.read();
      seen.push(t.agree());
    }
    expect(seen).toEqual([1, 2, 2, 2]);
    expect(t.reads()).toBe(2);
    // 값은 그대로고 그림만 바뀌면 이어서 세고, 새 값은 처음부터 센다
    t.show('100');
    await t.read();
    expect(t.agree()).toBe(2);
    t.show('120');
    await t.read();
    expect(t.agree()).toBe(1);
  });

  it('확인을 기다리는 동안 그림이 조금 바뀌어도 이어서 센다', async () => {
    const t = setup('pt', PT_RULE);
    t.show('401');
    await t.read();
    t.show('35');
    await t.read();
    t.show('35');
    expect(await t.read()).toBe(35);
  });

  it('같은 그림은 많아야 세 번만 읽는다', async () => {
    const t = setup('stat0');
    t.show('300');
    for (let i = 0; i < 8; i++) await t.read();
    expect(t.reads()).toBe(2);
    t.show('1', '2', '3', '4');
    for (let i = 0; i < 8; i++) expect(await t.read()).toBe(300);
    expect(t.reads()).toBe(3);
    t.show('');
    for (let i = 0; i < 8; i++) expect(await t.read()).toBe(300);
    expect(t.reads()).toBe(3);
  });
});
