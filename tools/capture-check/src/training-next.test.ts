/**
 * 화면을 떠나지 않고 내용만 바뀌는 경우를 태블릿 실기기 프레임으로 지킨다: 바로 이어진 다음 이벤트(D130),
 * 그 자리에서 '획득 완료'가 된 스킬(D129).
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
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(path.join(DIR, `tablet_${name}.jpg`))
    .resize({ width: 720, height: 1148, fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
/** 상자(720×1148 좌표) 안만 고친 그림 */
function painted(
  img: RgbaImage,
  box: { x: number; y: number; width: number; height: number },
  colorAt: (x: number, y: number) => ArrayLike<number>,
): RgbaImage {
  const data = new Uint8ClampedArray(img.data);
  for (let y = box.y; y < box.y + box.height; y++)
    for (let x = box.x; x < box.x + box.width; x++)
      data.set(colorAt(x, y), (y * img.width + x) * 4);
  return { ...img, data };
}

const hangul = (s: string | null) => (s ?? '').replace(/[^가-힣]/g, '');

describe.skipIf(!hasKoreanFont)('같은 화면에서 내용만 바뀜', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  async function run(
    images: RgbaImage[],
    occlusionsAt: (frame: number) => NormRect[] = () => [],
  ): Promise<RecognitionEvent[]> {
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const events: RecognitionEvent[] = [];
    let index = -1;
    await createCapturePipeline({
      source: arraySource(
        images.map((i, k) => async () => {
          index = k;
          return i;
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
  const eventsOf = (all: RecognitionEvent[]) => {
    const byKey = new Map(all.flatMap((e) => (e.type === 'training-event' ? [[e.key, e]] : [])));
    return [...byKey.values()].map((e) => ({
      title: hangul(e.title),
      choices: e.choices.map(hangul),
    }));
  };
  const SR = { title: '프린세스도주', choices: ['다음은술래교대', '핸디캡을좀주는게어때'] };
  const R = { title: '꽃집에서의페이지', choices: ['물주는거도와줄까', '꽃진열하고올까'] };

  it('띠 색이 같은 이벤트가 바로 이어지면 새 이벤트로 나누고 선택지도 새로 읽는다(D130)', async () => {
    const [a, b] = [await load('event_support_sr'), await load('event_support_r')];
    expect(eventsOf(await run([a, a, a, a, b, b, b, b]))).toEqual([SR, R]);
  }, 120_000);

  it('제목 일부에 반짝임이 겹치거나 버블이 걸쳐도 이벤트를 나누지 않는다', async () => {
    const a = await load('event_support_sr');
    const sparkle = painted(a, { x: 150, y: 222, width: 22, height: 40 }, () => [
      255, 255, 255, 255,
    ]);
    expect(eventsOf(await run([a, a, a, sparkle, sparkle, sparkle, a, a]))).toEqual([SR]);
    // 버블이 제목 오른쪽 끝에 걸침(넓이의 20% 아래라 제목은 계속 읽는 자리)
    const bubble = { x: 600, y: 200, width: 70, height: 70 };
    const under = painted(a, bubble, () => [250, 250, 250, 255]);
    const at: NormRect = [600 / 720, 200 / 1148, 70 / 720, 70 / 1148];
    expect(
      eventsOf(await run([a, a, a, under, under, under, a], (k) => (k >= 3 && k < 6 ? [at] : []))),
    ).toEqual([SR]);
  }, 120_000);

  it.each([
    ['띠 오른쪽 밖의 버블', { x: 570, y: 200, width: 70, height: 70 }],
    ['띠 끝에 걸친 버블', { x: 440, y: 205, width: 60, height: 60 }],
    ['제목에 위쪽이 닿은 패널', { x: 60, y: 250, width: 600, height: 300 }],
  ])(
    '%s: 가만히 있으면 다음 이벤트를 놓치지 않고, 새로 뜨면 나누지 않는다(D197)',
    async (_, box) => {
      const a = await load('hint_01');
      const b = await load('event_support_r');
      const at: NormRect = [box.x / 720, box.y / 1148, box.width / 720, box.height / 1148];
      const under = (img: RgbaImage) => painted(img, box, () => [30, 34, 36, 255]);
      const next = await run(
        [a, a, a, b, b, b, b].map((i) => under(i)),
        () => [at],
      );
      const keys = [...new Set(next.flatMap((e) => (e.type === 'training-event' ? [e.key] : [])))];
      expect(keys).toHaveLength(2);
      const titles = eventsOf(next).map((e) => e.title);
      expect(titles[0]).toContain('성장의힌트');
      expect(titles[1]).toContain('꽃집에서의');
      // 앞 이벤트에 다음 이벤트의 선택지가 붙지 않는다
      expect(eventsOf(next)[0]!.choices).not.toContain('물주는거도와줄까');

      const same = await run([a, a, a, under(a), under(a), under(a), a, a], (k) =>
        k >= 3 && k < 6 ? [at] : [],
      );
      expect(eventsOf(same)).toHaveLength(1);
    },
    120_000,
  );

  it('"성장의 힌트" 바로 뒤의 "전설급 회식!?"을 새 이벤트로 읽고 선택지 셋을 붙인다(D197)', async () => {
    const [before, after] = [await load('hint_01'), await load('event_legend_dinner')];
    /** 화면을 dy픽셀 올린다: 글자가 견주는 칸에 걸리는 자리에 따라 차이가 달라진다 */
    const lifted = (img: RgbaImage, dy: number): RgbaImage => {
      const data = new Uint8ClampedArray(img.data);
      data.copyWithin(0, dy * img.width * 4);
      return { ...img, data };
    };
    for (const dy of [0, 1, 2]) {
      const [a, b] = [lifted(before, dy), lifted(after, dy)];
      const got = eventsOf(await run([a, a, a, b, b, b, b]));
      expect(got, `${dy}`).toHaveLength(2);
      expect(got[1]).toEqual({
        title: '전설급회식',
        choices: ['세인트라이트에게말을건다', '스피드심볼리에게말을건다', '하이세이코에게말을건다'],
      });
      expect(got[0]!.choices.join()).not.toContain('말을건다');
    }
  }, 120_000);

  it("이름은 그대로인 채 '획득 완료'로 바뀐 줄을 알린다(D129)", async () => {
    const before = await load('skill_top');
    // 첫 줄(획득 완료)의 오른쪽 칸을 −·+ 단추 자리까지 둘째 줄에 옮긴다. 줄 간격 163px
    const after = painted(before, { x: 480, y: 602, width: 160, height: 78 }, (x, y) => {
      const o = ((y - 163) * before.width + x) * 4;
      return before.data.subarray(o, o + 4);
    });
    const last = (all: RecognitionEvent[]) =>
      all.flatMap((e) =>
        e.type === 'training-skill' && hangul(e.name).startsWith('반짝이는') ? [e] : [],
      );
    const seen = last(await run([before, before, before, after, after]));
    expect(seen[0]!.acquired).toBeUndefined();
    expect(seen.at(-1)).toMatchObject({ acquired: true, hintLv: null, cost: null });
    // 같은 줄이다: 새 줄로 다시 읽느라 테두리가 사라졌다 나타나지 않는다
    expect(new Set(seen.map((e) => e.key)).size).toBe(1);
  }, 120_000);
});
