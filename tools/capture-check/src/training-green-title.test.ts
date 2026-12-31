/**
 * 연두 띠(메인 시나리오) 이벤트의 제목 읽기(T03 D165). 다른 색 띠보다 획이 잘 끊겨, 화면이 작거나 압축이 심하면 깨졌다.
 * 실기기 프레임을 줄이고 다시 압축해 읽는다.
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
import { createFrameAnalyzer, type OcrEngine } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

describe.skipIf(!hasKoreanFont)('연두 띠 이벤트 제목(D165)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  /** 같은 화면을 네 번 처리한다. 읽은 이벤트와 한 줄 읽기(psm 7)를 부른 횟수 */
  async function read(name: string, width: number, quality: number, frames = 4) {
    const jpg = await sharp(path.join(ROOT, 'fixtures/capture', `${name}.jpg`))
      .resize({ width })
      .jpeg({ quality })
      .toBuffer();
    const { data, info } = await sharp(jpg)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let lines = 0;
    const counted: OcrEngine = {
      recognize: (image, opts) => {
        if (opts?.psm === 7) lines++;
        return ocr.recognize(image, opts);
      },
      dispose: async () => {},
    };
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const events: RecognitionEvent[] = [];
    await createCapturePipeline({
      source: arraySource(
        Array.from({ length: frames }, () => async () => ({
          width: info.width,
          height: info.height,
          data: new Uint8ClampedArray(data),
        })),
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
      ocr: counted,
      ...(name.startsWith('fold/fold_')
        ? { areaCandidates: () => [[0, 101 / 2520, 1, 1 - 101 / 2520]] }
        : {}),
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();
    return {
      lines,
      events: events.flatMap((e) => (e.type === 'training-event' ? [e] : [])),
    };
  }

  it.each([
    ['tablet/tablet_event_scenario', 720, 95, '제1차건설계획을앞두고!'],
    ['tablet/tablet_event_scenario', 640, 60, '제1차건설계획을앞두고!'],
    ['tablet/tablet_event_scenario', 560, 95, '제1차건설계획을앞두고!'],
    ['fold/fold_training_16', 1080, 95, '무인도프로젝트,시동!'],
    ['fold/fold_training_16', 720, 60, '무인도프로젝트,시동!'],
    ['fold/fold_training_16', 600, 95, '무인도프로젝트,시동!'],
  ] as const)(
    '%s 폭 %i 품질 %i',
    async (name, width, quality, title) => {
      const { events } = await read(name, width, quality);
      expect(events.at(-1)?.title?.replace(/\s/g, '')).toBe(title);
      expect(new Set(events.map((e) => e.key)).size).toBe(1);
    },
    60_000,
  );

  it('연두 띠는 한 번, 다른 띠는 두 번 읽는다', async () => {
    const green = await read('tablet/tablet_event_scenario', 720, 95, 1);
    const blue = await read('tablet/tablet_event_support_r', 720, 95, 1);
    expect([green.lines, blue.lines]).toEqual([1, 2]);
  }, 60_000);
});
