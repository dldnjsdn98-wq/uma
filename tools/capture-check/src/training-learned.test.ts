/**
 * 스킬을 고르고, 확인하고, 배우는 과정(T03 D196·D188)을 태블릿 실기기 캡처로 지킨다.
 * 고르기만 한 줄은 배운 것이 아니고, 완료 창을 보거나 표시만 남은 줄을 봐야 배운 것이다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  trainingLearnedRecognizer,
  type RecognitionEvent,
} from '@uma/capture';
import type { FrameSource, NormRect } from '@uma/schema/capture';
import type { OcrEngine } from '@uma/vision';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

type PickedRows = NonNullable<Parameters<typeof trainingLearnedRecognizer>[0]>;
type Skill = Extract<RecognitionEvent, { type: 'training-skill' }>;

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .resize({ width: 720, height: 1148, fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
/** 상자 안을 from 그림의 같은 가로 자리, 세로 dy만큼 떨어진 곳에서 옮겨 온다 */
function pasted(
  to: RgbaImage,
  from: RgbaImage,
  box: { x: number; y: number; width: number; height: number },
  dy = 0,
): RgbaImage {
  const data = new Uint8ClampedArray(to.data);
  for (let y = box.y; y < box.y + box.height; y++) {
    const at = ((y + dy) * from.width + box.x) * 4;
    data.set(from.data.subarray(at, at + box.width * 4), (y * to.width + box.x) * 4);
  }
  return { ...to, data };
}
const hangul = (s: string | null) => (s ?? '').replace(/[^가-힣]/g, '');

describe.skipIf(!hasKoreanFont)('스킬을 배우는 과정(D196·D188)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  async function run(
    images: RgbaImage[],
    occlusionsAt: (frame: number) => NormRect[] = () => [],
    /** 프레임마다의 시각(ms). 없으면 0.4초 간격 */
    times?: readonly number[],
    o: {
      /** 다른 글자 인식 엔진 */
      ocr?: OcrEngine;
      /** 스킬 화면 인식기 대신, 고른 표시를 보았다고 할 줄 */
      picked?: PickedRows;
    } = {},
  ): Promise<Skill[]> {
    const registry = createRecognizerRegistry();
    if (o.picked) registry.register('learned', () => trainingLearnedRecognizer(o.picked));
    else registerTrainingRecognizers(registry);
    const events: RecognitionEvent[] = [];
    let index = -1;
    const even = arraySource(
      images.map((image, k) => async () => {
        index = k;
        return image;
      }),
      { intervalMs: 400 },
    );
    const source: FrameSource = {
      ...even,
      async *frames() {
        for await (const f of even.frames()) yield { ...f, at: times?.[f.index] ?? f.at };
      },
    };
    await createCapturePipeline({
      source,
      analyzer: localAnalyzer(
        createFrameAnalyzer({
          matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
          templates: async () => [],
        }),
      ),
      profiles: loadScreenProfiles(),
      registry,
      ocr: o.ocr ?? ocr,
      occlusions: () => occlusionsAt(index),
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    return events.flatMap((e) => (e.type === 'training-skill' ? [e] : []));
  }
  /** key마다 마지막 값 */
  const last = (events: Skill[]) => [...new Map(events.map((e) => [e.key, e])).values()];
  const brief = (e: Skill) => [hangul(e.name), e.hintLv, e.cost, e.acquired ?? false];
  const NAMES = ['정신력', '내면의짐승'];

  it('고르기만 한 줄은 배운 것이 아니다. 힌트 Lv은 남고 Pt는 모른다', async () => {
    const picked = await load('skill_buy_selected');
    const events = await run([picked, picked, picked]);
    expect(events.some((e) => e.acquired)).toBe(false);
    expect(last(events).map(brief)).toEqual(NAMES.map((n) => [n, 3, null, false]));
  }, 60_000);

  it('배운 줄은 − 자리만 가려져도 배운 것이다. 처음부터 가려졌으면 배운 것으로 굳히지 않는다(D408)', async () => {
    const after = await load('skill_buy_after');
    const minus: NormRect[] = [[0.712, 0.33, 0.02, 0.5]];
    const frames = Array.from({ length: 7 }, () => after);
    const seen = await run(frames, (k) => (k >= 3 && k < 5 ? minus : []));
    const learned = seen.filter((e) => e.acquired).map((e) => e.key);
    expect(learned.length).toBeGreaterThan(0);
    for (const e of last(seen)) if (learned.includes(e.key)) expect(e.acquired).toBe(true);
    expect(seen.filter((e) => learned.includes(e.key))).toHaveLength(learned.length);
    expect((await run(frames, () => minus)).some((e) => e.acquired)).toBe(false);
  }, 60_000);

  it('확인 창을 보고 완료 창이 뜨면 배운 것으로 한 번 낸다. 스킬 화면의 줄과 key가 다르다', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    const events = await run([picked, picked, confirm, confirm, done, done, done]);
    const learned = events.filter((e) => e.acquired);
    expect(learned.map(brief)).toEqual(NAMES.map((n) => [n, null, null, true]));
    const rows = new Set(events.filter((e) => !e.acquired).map((e) => e.key));
    expect(learned.some((e) => rows.has(e.key))).toBe(false);
    expect(new Set(learned.map((e) => e.key)).size).toBe(2);
  }, 60_000);

  it('확인 창에서 취소하고 돌아오면 배운 것이 없다. 다시 확인하면 그때의 것만 낸다', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    expect((await run([picked, confirm, confirm, picked, picked])).some((e) => e.acquired)).toBe(
      false,
    );
    // 취소하고 한참 뒤에 확인 창을 놓치고 완료 창만 보면 이름을 모른다
    const later = [picked, confirm, ...Array.from({ length: 6 }, () => picked), done, done];
    expect((await run(later)).some((e) => e.acquired)).toBe(false);
    // 스킬 화면을 거치지 않은 창은 보지 않는다
    expect(await run([confirm, confirm, done, done])).toEqual([]);
  }, 60_000);

  it('확인 창이 흐려진 프레임에서 같은 카드를 다르게 읽어도 카드 수만큼만 낸다(D391)', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    // 카드들이 옅어지고 한 이름의 앞부분이 지워진 그림: 카드 수는 같고 글자만 달리 읽힌다
    const { width } = confirm;
    const faded = { ...confirm, data: new Uint8ClampedArray(confirm.data) };
    for (let i = 100 * width * 4; i < 600 * width * 4; i++) if (i % 4 < 3) faded.data[i]! += 18;
    for (let y = 280; y < 330; y++)
      for (let x = 170; x < 215; x++)
        faded.data.copyWithin((y * width + x) * 4, (y * width + 520) * 4, (y * width + 521) * 4);
    for (const dialogs of [
      [confirm, confirm, faded],
      [faded, confirm, confirm],
      // 한 장씩만 봤으면 스킬 화면에서 고른 이름과 닮은 쪽이다
      [confirm, faded],
      [faded, confirm],
    ]) {
      const learned = (await run([picked, picked, ...dialogs, done, done])).filter(
        (e) => e.acquired,
      );
      expect(learned.map((e) => hangul(e.name))).toEqual(NAMES);
    }
  }, 120_000);

  it('확인 창과 완료 창 사이에 스킬 화면이 잠깐 보여도 배운 것으로 낸다(D366)', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    for (const n of [1, 2, 3]) {
      const between = Array.from({ length: n }, () => picked);
      const events = await run([picked, picked, confirm, confirm, ...between, done, done]);
      expect(
        events.filter((e) => e.acquired).map((e) => hangul(e.name)),
        `${n}`,
      ).toEqual(NAMES);
    }
  }, 120_000);

  it('멈춘 확인 창은 2초에 한 장만 온다: 누르기 한참 전에 본 것이어도 배운 것으로 낸다(D366)', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    const learned = async (times: number[]) =>
      (await run([picked, picked, confirm, picked, done], undefined, times))
        .filter((e) => e.acquired)
        .map((e) => hangul(e.name));
    // 확인 창의 마지막 프레임 → 1.9초 뒤 스킬 화면 → 0.55초 뒤 완료
    expect(await learned([0, 400, 1000, 2900, 3450])).toEqual(NAMES);
    // 인식이 한참 멈춰 그 사이를 못 봤거나, 스킬 화면으로 돌아온 지 오래면 취소했을 수 있다
    expect(await learned([0, 400, 1000, 9000, 9550])).toEqual([]);
    expect(await learned([0, 400, 1000, 1500, 4000])).toEqual([]);
  }, 120_000);

  /** 이름이 짧으면 글자에 맞춰 자른 그림에서만 읽는 엔진(기기의 글자 인식). never = 아예 못 읽는 이름 */
  const weak = (never: RegExp): OcrEngine => ({
    ...ocr,
    async recognize(img, options) {
      const r = await ocr.recognize(img, options);
      const text = hangul(r.text);
      const lost =
        never.test(text) ||
        (text.length <= 3 && (img as RgbaImage).width > (img as RgbaImage).height * 8);
      return lost ? { ...r, text: '', lines: [] } : r;
    },
  });

  it('넓은 칸에서 놓친 짧은 이름은 글자에 맞춰 잘라 다시 읽는다(D398)', async () => {
    const [picked, confirm, done] = [
      await load('skill_top'),
      await load('learn143_confirm'),
      await load('learn143_done'),
    ];
    const events = await run([picked, picked, confirm, done], undefined, undefined, {
      ocr: weak(/^$/),
    });
    expect(events.filter((e) => e.acquired).map((e) => hangul(e.name))).toEqual([
      '한줄기질풍',
      '투쟁심',
    ]);
  }, 60_000);

  it('기기에서 놓친 "충동"을 네 장 가운데서 읽는다(D398, truth-153.json)', async () => {
    const [skills, confirm, done] = [
      await load('skill_top'),
      await load('learn153_confirm'),
      await load('learn143_done'),
    ];
    const events = await run([skills, confirm, done], undefined, undefined, { ocr: weak(/^$/) });
    expect(events.filter((e) => e.acquired).map((e) => hangul(e.name))).toEqual([
      '피어라피어라나',
      '선입직선',
      '충동',
      '투쟁본능',
    ]);
  }, 60_000);

  it('끝내 못 읽은 한 장은, 스크롤로 벗어난 고른 줄이 글자 수까지 맞을 때만 채운다(D398)', async () => {
    const [skills, confirm, done] = [
      await load('skill_top'),
      await load('learn143_confirm'),
      await load('learn143_done'),
    ];
    const learned = async (rows: [string, boolean][]) => {
      const picked: PickedRows = new Map(
        rows.map(([name, shown], i) => [`k1:${i}`, { name, shown }]),
      );
      const frames = [skills, confirm, confirm, done];
      const events = await run(frames, undefined, undefined, { ocr: weak(/투쟁심/), picked });
      return events.map((e) => hangul(e.name));
    };
    expect(await learned([['투쟁심', false]])).toEqual(['한줄기질풍', '투쟁심']);
    expect(
      await learned([
        ['한줄기 질풍', false],
        ['투쟁심', false],
      ]),
    ).toEqual(['한줄기질풍', '투쟁심']);
    // 풀린 줄일 수 있다: 글자 수가 다르거나 둘 가운데 어느 것인지 모르면 비운다
    expect(await learned([['충동', false]])).toEqual(['한줄기질풍']);
    expect(
      await learned([
        ['투쟁심', false],
        ['호전적', false],
      ]),
    ).toEqual(['한줄기질풍']);
    expect(await learned([])).toEqual(['한줄기질풍']);
  }, 60_000);

  it('카드 자리가 1px 흔들려도 같은 카드다: 못 읽은 카드를 잊지 않는다(D430)', async () => {
    const [skills, confirm, done] = [
      await load('skill_top'),
      await load('learn143_confirm'),
      await load('learn143_done'),
    ];
    // 카드 자리를 재는 오른쪽 띠만 한 줄 내린 그림
    const { width } = confirm;
    const shaken = { ...confirm, data: new Uint8ClampedArray(confirm.data) };
    const at = (x: number, y: number) => (y * width + x) * 4;
    for (let y = 900; y > 100; y--)
      shaken.data.set(confirm.data.subarray(at(585, y - 1), at(615, y - 1)), at(585, y));
    for (const dialogs of [
      [confirm, shaken],
      [shaken, confirm, shaken, confirm],
    ]) {
      const picked: PickedRows = new Map([['k1:0', { name: '투쟁심', shown: false }]]);
      const frames = [skills, ...dialogs, done];
      const events = await run(frames, undefined, undefined, { ocr: weak(/투쟁심/), picked });
      expect(events.map((e) => hangul(e.name))).toEqual(['한줄기질풍', '투쟁심']);
    }
  }, 60_000);

  it('취소하고 다른 스킬을 골라 사면 새 확인 창의 것만 낸다(D366)', async () => {
    const [picked, confirm, other, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('learn143_confirm'),
      await load('skill_buy_done'),
    ];
    const learned = async (images: RgbaImage[], at?: (frame: number) => NormRect[]) =>
      (await run(images, at)).filter((e) => e.acquired).map((e) => hangul(e.name));
    // 곧바로 새 확인 창이 떠도 앞의 이름과 섞지 않는다
    expect(await learned([picked, picked, confirm, picked, other, other, done])).toEqual([
      '한줄기질풍',
      '투쟁심',
    ]);
    // 새 확인 창의 이름이 끝까지 덮였으면, 앞에서 읽은 이름을 대신 내지 않는다
    const names: NormRect = [0.2, 95 / 1148, 0.58, 700 / 1148];
    expect(
      await learned([picked, picked, confirm, picked, other, other, done], (k) =>
        k === 4 || k === 5 ? [names] : [],
      ),
    ).toEqual([]);
  }, 120_000);

  it('완료 창을 놓쳐도 표시만 남은 줄을 보면 배운 것으로 낸다', async () => {
    const [picked, after] = [await load('skill_buy_selected'), await load('skill_buy_after')];
    const learned = last(
      (await run([picked, picked, after, after, after])).filter((e) => e.acquired),
    );
    expect(learned.map(brief)).toEqual(NAMES.map((n) => [n, null, null, true]));
  }, 60_000);

  it('고르기 전에 읽은 Pt는 고른 뒤에도 남고, 리셋하면 다시 살 수 있는 줄로 낸다', async () => {
    const plain = await load('skill_top');
    const picked = await load('skill_buy_selected');
    // 둘째 줄(카드 597)의 오른쪽에 고른 줄(카드 531)의 단추와 표시를 옮긴다
    const chosen = pasted(plain, picked, { x: 480, y: 600, width: 165, height: 80 }, 531 - 597);
    const events = await run([plain, plain, chosen, chosen, plain, plain]);
    const row = events.filter((e) => hangul(e.name).startsWith('반짝이는'));
    expect(row.some((e) => e.acquired)).toBe(false);
    expect(new Set(row.map((e) => e.key)).size).toBe(1);
    expect(brief(row.at(-1)!)).toEqual(['반짝이는별의보드빌', 3, 140, false]);
    // 고른 채로 처음 보고 나서 리셋한 줄도 Pt를 읽는다
    const reset = await run([chosen, chosen, plain, plain, plain]);
    const seen = reset.filter((e) => hangul(e.name).startsWith('반짝이는'));
    expect(brief(seen.at(-1)!)).toEqual(['반짝이는별의보드빌', 3, 140, false]);
  }, 60_000);

  it('확인 창의 카드가 덮였다가 보이면 그림이 그대로여도 읽는다(D333)', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    const second: NormRect = [0.2, 280 / 1148, 0.5, 60 / 1148];
    const learned = (
      await run([picked, confirm, confirm, confirm, done], (k) => (k === 1 ? [second] : []))
    ).filter((e) => e.acquired);
    expect(learned.map((e) => hangul(e.name))).toEqual(NAMES);
  }, 60_000);

  it('확인 창의 이름이 끝까지 덮였으면, 카드 수가 맞을 때만 스킬 화면에서 고른 줄로 채운다(D333)', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    const cards: NormRect = [0.2, 95 / 1148, 0.58, 700 / 1148];
    const learn = async (dialog: RgbaImage, over: NormRect) =>
      (
        await run([picked, picked, picked, dialog, dialog, done, done, done], (k) =>
          k === 3 || k === 4 ? [over] : [],
        )
      ).filter((e) => e.acquired);
    const both = await learn(confirm, cards);
    expect(both.map(brief)).toEqual(NAMES.map((n) => [n, null, null, true]));
    // 카드를 세는 자리까지 덮였으면 몇 장인지 모른다
    expect(await learn(confirm, [0.1, 100 / 1148, 0.8, 600 / 1148])).toEqual([]);
    // 확인 창에는 한 장뿐이다: 고른 표시 둘 가운데 하나는 풀렸다
    const card = { x: 50, y: 273, width: 620, height: 152 };
    const one = pasted(confirm, confirm, card, 300);
    expect(await learn(one, cards)).toEqual([]);
    // 이름이 하나 읽히면 그것만 낸다
    const second: NormRect = [0.2, 280 / 1148, 0.5, 60 / 1148];
    const three = pasted(confirm, confirm, { ...card, y: 435 }, 273 - 435);
    expect(
      (await learn(three, [0.2, 280 / 1148, 0.5, 260 / 1148])).map((e) => hangul(e.name)),
    ).toEqual(['정신력']);
    expect((await learn(confirm, second)).map((e) => hangul(e.name)).sort()).toEqual(
      [...NAMES].sort(),
    );
  }, 60_000);

  it('우리 창이 − 단추를 덮으면 배운 것으로 굳히지 않고, 덮인 이름은 내지 않는다', async () => {
    const [picked, confirm, done] = [
      await load('skill_buy_selected'),
      await load('skill_buy_confirm'),
      await load('skill_buy_done'),
    ];
    const minus: NormRect = [485 / 720, 585 / 1148, 40 / 720, 40 / 1148];
    expect((await run([picked, picked], () => [minus])).some((e) => e.acquired)).toBe(false);
    const second: NormRect = [0.2, 280 / 1148, 0.5, 60 / 1148];
    const learned = (
      await run([picked, confirm, confirm, done], (k) => (k === 1 || k === 2 ? [second] : []))
    ).filter((e) => e.acquired);
    expect(learned.map((e) => hangul(e.name))).toEqual(['정신력']);
  }, 60_000);
});
