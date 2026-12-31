/**
 * 우리 창이 '스킬 Pt' 칸 머리를 덮어 이벤트로 판정된 훈련 메뉴(파란 이름 띠)에서 이벤트를 내지 않는지(T03 D327).
 * 글자 인식은 늘 같은 글자를 돌려주는 것으로 바꿔, 이벤트를 읽기만 하면 사건이 나오게 한다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadScreenProfiles, localAnalyzer, trainingEventRecognizer } from '@uma/capture';
import { createFrameAnalyzer, type OcrEngine } from '@uma/vision';
import type { NormRect, ScreenKind } from '@uma/schema/capture';
import { ROOT } from './harness.ts';

const profiles = loadScreenProfiles();
const TEXT = '러닝 머신';
const ocr: OcrEngine = {
  recognize: async () => ({ text: TEXT, lines: [{ text: TEXT, confidence: 90 }] }) as never,
  dispose: async () => undefined,
};

/** 창 자리. 버블은 '스킬 Pt' 둘레, 패널은 위에서 아래로 옮긴다 */
const BUBBLES: NormRect[] = [0.75, 0.78, 0.81, 0.84, 0.87].flatMap((x) =>
  [0.6, 0.62, 0.64].map((y): NormRect => [x, y, 0.09, 0.056]),
);
const PANELS: NormRect[] = (
  [
    [0.07, 0.86, 0.2],
    [0.07, 0.86, 0.34],
    [0.5, 0.5, 0.4],
  ] as const
).flatMap(([x, w, h]) => Array.from({ length: 14 }, (_, i): NormRect => [x, i * 0.05, w, h]));
/** 돌아간다 단추와 '결정' 화살표를 함께 덮어 메뉴인지 알 수 없는 자리 */
const BOTH = (r: NormRect) => r[2] === 0.86 && r[3] === 0.34 && r[1] >= 0.64;

/** 앱의 화면 녹화처럼 창을 그려 넣은 프레임 */
async function painter(name: string) {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .resize({ width: 360 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  return ([x, y, w, h]: NormRect) => {
    const px = new Uint8ClampedArray(data);
    for (let j = Math.round(y * height); j < Math.min(height, (y + h) * height); j++)
      for (let i = Math.round(x * width); i < Math.min(width, (x + w) * width); i++)
        px.set([250, 250, 252], (j * width + i) * 4);
    return { width, height, data: px };
  };
}

/** 창 자리마다 같은 화면을 네 장 이어 보여 준다: 판정과, 이벤트 사건이 나왔는지 */
async function look(name: string, windows: readonly NormRect[]) {
  const paint = await painter(name);
  const out: { at: NormRect; kind: ScreenKind; read: boolean }[] = [];
  for (const at of windows) {
    const pixels = paint(at);
    const analyzer = localAnalyzer(
      createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }),
    );
    const recognizer = trainingEventRecognizer();
    let kind: ScreenKind = 'other';
    let read = false;
    for (let index = 0; index < 4; index++) {
      const { width, height } = pixels;
      const info = await analyzer.ingest(
        { index, at: index * 400, width, height, pixels },
        { profiles, occlusions: [at] },
      );
      kind = info.kind;
      const events = await recognizer.recognize(
        { index, at: index * 400, info, kindChanged: index === 0 },
        { analyzer, ocr, signal: new AbortController().signal, options: {} },
      );
      read ||= events.some((e) => e.type === 'training-event');
    }
    out.push({ at, kind, read });
  }
  return out;
}

describe('이벤트로 보인 훈련 메뉴(D327)', () => {
  it.each(['menu130_18', 'menu130_24', 'menu130_25'])('%s: 이벤트를 내지 않는다', async (name) => {
    const seen = await look(name, [...BUBBLES, ...PANELS]);
    const asEvent = seen.filter((s) => s.kind === 'training-event');
    expect(asEvent.length).toBeGreaterThanOrEqual(30);
    expect(asEvent.filter((s) => s.read && !BOTH(s.at)).map((s) => s.at)).toEqual([]);
  });

  it.each([
    'event_scenario',
    'event_support_r',
    'event_support_sr',
    'event_hint_hanshin',
    'event_legend_dinner',
    'panel_event_open',
  ])('%s: 같은 자리를 덮어도 진짜 이벤트는 읽는다', async (name) => {
    // 제목 띠(위에서 0.16~0.23)를 덮지 않는 자리
    const seen = await look(name, [...BUBBLES, ...PANELS.filter((r) => r[1] >= 0.25)]);
    expect(seen.filter((s) => s.kind !== 'training-event' || !s.read)).toEqual([]);
  });

  it('메뉴에서 바로 이벤트로 넘어가면 새 이벤트로 읽는다', async () => {
    const [menu, event] = [await painter('menu130_18'), await painter('event_scenario')];
    const at = BUBBLES[0]!;
    const analyzer = localAnalyzer(
      createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }),
    );
    const recognizer = trainingEventRecognizer();
    const got: boolean[] = [];
    for (const [index, paint] of [menu, menu, event, event, event].entries()) {
      const pixels = paint(at);
      const { width, height } = pixels;
      const info = await analyzer.ingest(
        { index, at: index * 400, width, height, pixels },
        { profiles, occlusions: [at] },
      );
      const events = await recognizer.recognize(
        { index, at: index * 400, info, kindChanged: index === 0 },
        { analyzer, ocr, signal: new AbortController().signal, options: {} },
      );
      got.push(events.some((e) => e.type === 'training-event'));
    }
    expect(got.slice(0, 2)).toEqual([false, false]);
    expect(got.slice(2)).toContain(true);
  });
});
