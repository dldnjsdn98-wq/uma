/**
 * APK 132 태블릿 실기기 캡처(정답 truth-132.json)로 지키는 것: 인자 계승의 힌트(D206), '힌트 Lv 최대'(D207),
 * 결과 창과 함께 뜨는 스킬 이름판(D209), 창이 덮은 뒤 잘못 읽힌 제목(D210).
 */
import fs from 'node:fs';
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
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type OcrEngine, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
const TRUTH = JSON.parse(fs.readFileSync(path.join(DIR, 'truth-132.json'), 'utf8')) as {
  occlusions: Record<string, NormRect>;
  skills: Record<string, { rows: { name: string; hintLv: number; cost: number }[] }>;
};
const BUBBLE = TRUTH.occlusions.bubble!;

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(path.join(DIR, `tablet_${name}.jpg`))
    .resize({ width: 720, height: 1148, fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

async function run(
  images: RgbaImage[],
  ocr: OcrEngine,
  occlusionsAt: (frame: number) => NormRect[] = () => [],
): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let index = -1;
  await createCapturePipeline({
    source: arraySource(
      images.map((image, k) => async () => {
        index = k;
        return image;
      }),
      { intervalMs: 400 },
    ),
    analyzer: localAnalyzer(
      createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }),
    ),
    profiles: loadScreenProfiles(),
    registry,
    ocr,
    occlusions: () => occlusionsAt(index),
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}
const hintsOf = (events: RecognitionEvent[]) =>
  events.flatMap((e) => (e.type === 'training-hint' ? [e] : []));
/** 스킬 이름의 한글과 끝의 오른 값 */
const brief = (text: string | null) => [
  /^[^가-힣]*(.*?)[』」]?의 힌트/.exec(text ?? '')?.[1]?.replace(/[^가-힣]/g, ''),
  Number(/(\d)\s*올랐다/.exec(text ?? '')?.[1]),
];

describe.skipIf(!hasKoreanFont)('APK 132 캡처', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  describe('인자 계승의 힌트(D206)', () => {
    const screens = () => Promise.all([1, 2, 3, 4, 5].map((n) => load(`inherit132_${n}`)));

    it('줄이 흐르며 다시 보여도 힌트마다 한 번만 낸다', async () => {
      const images = await screens();
      const hints = hintsOf(
        await run(
          images.flatMap((i) => [i, i]),
          ocr,
          () => [BUBBLE],
        ),
      );
      expect(hints.map((h) => brief(h.text))).toEqual([
        ['계속계속반짝여서', 2],
        ['페이스업', 1],
        ['발판', 2],
        ['교토경기장', 3],
        ['투쟁심', 1],
        ['장난은끝이야', 4],
        ['레이스의진수지', 4],
        ['가을우마무스메', 1],
      ]);
      expect(new Set(hints.map((h) => h.key)).size).toBe(8);
    }, 60_000);

    it('흐르는 중에 끝이 잘린 줄은 읽지 않는다', async () => {
      const scrolling = await load('inherit132_4');
      const hints = hintsOf(await run([scrolling, scrolling], ocr, () => [BUBBLE]));
      expect(hints.map((h) => brief(h.text))).toEqual([
        ['투쟁심', 1],
        ['장난은끝이야', 4],
      ]);
    }, 60_000);

    it('육성 메인을 거친 다음 계승은 따로 센다', async () => {
      const [first, main] = [await load('inherit132_3'), await load('hud_left09')];
      const hints = hintsOf(await run([first, first, main, main, first, first], ocr));
      expect(hints).toHaveLength(6);
      expect(new Set(hints.map((h) => h.key)).size).toBe(6);
    }, 60_000);

    it('이벤트의 결과 창이 HUD 없이 남아 있어도 다시 세지 않는다', async () => {
      const event = await load('event_hint_hanshin');
      // HUD와 제목 띠를 지워 other로 보이게 한다. 결과 창은 그대로다
      const data = new Uint8ClampedArray(event.data);
      data.fill(200, 0, 300 * event.width * 4);
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
      const bare = { ...event, data };
      const alone = await run([bare, bare], ocr);
      expect(alone.some((e) => e.type === 'screen' && e.kind === 'other')).toBe(true);
      expect(hintsOf(alone)).toHaveLength(1);
      expect(hintsOf(await run([event, event, event, bare, bare], ocr))).toHaveLength(1);
    }, 60_000);
  });

  it("'힌트 Lv 최대'는 5다. 다른 줄의 Lv과 비용은 정답과 같다(D207)", async () => {
    for (const [file, { rows }] of Object.entries(TRUTH.skills)) {
      const image = await load(file.slice('tablet_'.length, -'.jpg'.length));
      const events = await run([image, image, image], ocr, () => [BUBBLE]);
      const seen = new Map(
        events.flatMap((e) => (e.type === 'training-skill' ? [[e.key, e]] : [])),
      );
      const got = [...seen.values()].map((e) => [e.hintLv, e.cost]);
      expect(got, file).toEqual(rows.map((r) => [r.hintLv, r.cost]));
    }
  }, 60_000);

  it.each(['hint_01', 'hint_02', 'event_hint_hanshin'])(
    '%s: 결과 창이 떠 있으면 스킬 이름판을 선택지로 내지 않는다(D209)',
    async (name) => {
      const image = await load(name);
      const events = await run([image, image, image], ocr);
      const titles = events.flatMap((e) => (e.type === 'training-event' ? [e] : []));
      expect(titles.length).toBeGreaterThan(0);
      for (const e of titles) expect(e.choices).toEqual([]);
      expect(hintsOf(events)).toHaveLength(1);
    },
    60_000,
  );
});

describe('창이 덮은 제목(D210)', () => {
  it('창이 띠를 더 덮은 뒤 똑같이 잘못 읽힌 제목이 앞의 제목을 이기지 않는다', async () => {
    const image = await load('event_support_sr');
    // 맞는 제목은 한 글자씩 다르게, 잘린 제목은 늘 같게 읽힌다
    const clear = ['요정님이 있는 교싶', '요정님이 있는 고실', '요점님이 있는 교실'];
    let frame = 0;
    const ocr: OcrEngine = {
      recognize: async () => {
        const text = frame < 3 ? clear[frame]! : 'R극 loRRdA';
        return { text, confidence: 90, lines: [{ text, confidence: 90 }], words: [] };
      },
      dispose: async () => {},
    } as unknown as OcrEngine;
    // 제목 칸(0.192~0.222)의 아랫부분에 걸친 패널
    const panel: NormRect = [0.2, 0.2175, 0.5, 0.3];
    const events = await run(
      Array.from({ length: 8 }, () => image),
      ocr,
      (k) => {
        frame = k;
        return k < 3 ? [] : [panel];
      },
    );
    const titles = events.flatMap((e) => (e.type === 'training-event' ? [e.title] : []));
    expect(titles.length).toBeGreaterThan(0);
    for (const t of titles) expect(t).toMatch(/있는/);
  });
});

describe.skipIf(!hasKoreanFont)('버블이 왼쪽 끝에 닿은 제목(D316)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  /**
   * 제목 칸(왼쪽 97, 가운데 y 237) 왼쪽 끝에 지름 60의 버블을 그린다. over = 칸 안으로 들어온 폭.
   * cy 253은 화면을 알아보는 띠의 윗줄을 비워 둔 자리, 237은 그 줄까지 덮은 자리(D328)
   */
  const withBubble = (image: RgbaImage, over: number, cy: number): [RgbaImage, NormRect] => {
    const data = new Uint8ClampedArray(image.data);
    const [cx, r] = [97 + over - 30, 30];
    for (let y = cy - r; y < cy + r; y++)
      for (let x = Math.max(0, cx - r); x < cx + r; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < r)
          data.set(d < r - 4 ? [245, 246, 243, 255] : [27, 36, 32, 255], (y * image.width + x) * 4);
      }
    const { width: w, height: h } = image;
    return [{ ...image, data }, [(cx - r) / w, (cy - r) / h, (2 * r) / w, (2 * r) / h]];
  };

  it.each([
    ['event_support_sr', 32, /세스, ?도주!$/],
    ['event_support_r', 32, /에서의 ?1페이지$/],
    ['event_scenario', 32, /건설 ?계획을 ?앞두고!$/],
  ] as const)(
    '%s: 가린 첫 글자를 뺀 나머지를 읽는다',
    async (name, over, rest) => {
      for (const cy of [253, 237]) {
        const [image, bubble] = withBubble(await load(name), over, cy);
        const events = await run([image, image, image], ocr, () => [bubble]);
        const titles = events.flatMap((e) => (e.type === 'training-event' ? [e.title] : []));
        expect(titles.at(-1), `cy ${cy}`).toMatch(rest);
      }
    },
    60_000,
  );
});
