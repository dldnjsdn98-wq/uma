/**
 * 목표 스킬 테두리(TRN-12)가 전체 화면 공유에 함께 찍혀도 화면 판별과 줄 인식이 그대로인지(합성 기준).
 * 안드로이드는 테두리를 지운 프레임을 보내지만(T19), 덜 지워져도 깨지지 않는지 본다.
 * 모양은 T19와 같다: 줄 상자 바깥의 선 + 가로 62~72%, 위쪽 25% 안의 짧은 표시.
 */
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import type { RecognitionEvent, TrainingSkillRow } from '@uma/schema/capture';
import { trainingScenario } from '../../../fixtures/capture/training-screens.mjs';
import { hasKoreanFont, nodeOcr } from './harness.ts';
import { runTraining } from './training.ts';

type Image = { width: number; height: number; data: Uint8ClampedArray };
type Rows = Extract<RecognitionEvent, { type: 'training-skill-rows' }>;

function withOutlines(img: Image, rows: readonly TrainingSkillRow[]): Image {
  const out = { ...img, data: new Uint8ClampedArray(img.data) };
  const fill = (x0: number, y0: number, x1: number, y1: number, c: number[]) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.height, y1); y++)
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(img.width, x1); x++)
        out.data.set([...c, 255], (y * img.width + x) * 4);
  };
  rows.forEach((r, i) => {
    const c = i % 2 ? [40, 150, 90] : [200, 60, 40];
    const [x, y, w, h] = [
      r.rect[0] * img.width,
      r.rect[1] * img.height,
      r.rect[2] * img.width,
      r.rect[3] * img.height,
    ];
    const t = img.width * 0.006;
    fill(x - t, y - t, x + w + t, y, c);
    fill(x - t, y + h, x + w + t, y + h + t, c);
    fill(x - t, y, x, y + h, c);
    fill(x + w, y, x + w + t, y + h, c);
    fill(x + w * 0.62, y, x + w * 0.72, y + h * 0.25, c);
  });
  return out;
}

describe.skipIf(!hasKoreanFont)('테두리가 찍힌 스킬 화면(합성 기준)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  const shown = (events: RecognitionEvent[]) =>
    events.filter((e): e is Rows => e.type === 'training-skill-rows');

  it('판별·이름·key가 그대로이고, 스크롤하면 남은 테두리가 있어도 움직임으로 안다', async () => {
    const s = await trainingScenario(sharp, { seed: 3, width: 720, height: 1280 });
    const skills = s.frames.filter((_, i) => s.frameKinds[i] === 'training-skills');
    const still = (await skills[2]!()) as Image;
    const next = (await skills[3]!()) as Image;
    const plain = await runTraining([async () => still, async () => still], s.truth.deck, ocr);
    const before = shown(plain.events).at(-1)!;
    expect(before.rows.filter((r) => r.sure).length).toBeGreaterThanOrEqual(5);

    const marked = withOutlines(still, before.rows);
    const run = await runTraining(
      [
        async () => still,
        async () => still,
        async () => marked,
        async () => marked,
        async () => withOutlines(next, before.rows),
        async () => next,
        async () => next,
      ],
      s.truth.deck,
      ocr,
    );
    expect(run.kinds).toEqual(Array(7).fill('training-skills'));
    const events = shown(run.events);
    const at = events.findIndex((e) => e.moving);
    // 테두리가 생겨도 줄과 key가 그대로다(지웠다 다시 그리며 깜빡이지 않는다)
    expect(events[at - 1]!.rows).toEqual(before.rows);
    expect(at).toBe(shown(plain.events).length);
    // 스크롤한 뒤 멈추면 다시 확실한 줄을 낸다
    expect(events.at(-1)!.moving).toBe(false);
    expect(events.at(-1)!.rows.filter((r) => r.sure).length).toBeGreaterThanOrEqual(4);
  }, 120_000);
});
