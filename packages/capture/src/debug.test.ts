/**
 * 진단 로그(UmaCapture)와 돌파 표 모으기: 로그는 숫자·id만, 프레임당 줄 수 제한, 기본은 끔.
 */
import { describe, expect, it } from 'vitest';
import type { FrameInfo } from '@uma/vision';
import { frameLogLine } from './diag.ts';
import { createCapturePipeline, DEBUG_LINES_PER_FRAME } from './pipeline.ts';
import { createRecognizerRegistry } from './registry.ts';
import { limitBreakVote } from './recognizers/candidates.ts';
import { arraySource } from './sources.ts';

const solid = (v: number, w = 32, h = 32) => ({
  width: w,
  height: h,
  data: new Uint8ClampedArray(w * h * 4).fill(v),
});

describe('limitBreakVote', () => {
  it('다수결이 기본: 같은 값이 많으면 그 값, 반반이면 충돌', () => {
    expect(limitBreakVote([3, 3, 2])).toMatchObject({ value: 3, conflict: false });
    expect(limitBreakVote([3, 2]).conflict).toBe(true);
    expect(limitBreakVote([null, null]).value).toBeNull();
    expect(limitBreakVote([0, 0, 0]).value).toBe(0);
  });
  it('0이 이겨도 0이 아닌 같은 값이 2표 이상이면 그 값(틀린 0이 덮어쓰지 않게)', () => {
    expect(limitBreakVote([0, 0, 0, 4, 4])).toMatchObject({ value: 4, votes: 2, conflict: false });
    expect(limitBreakVote([0, 0, 2, 2])).toMatchObject({ value: 2, conflict: false });
    // 0이 아닌 표가 한 장뿐이면 0
    expect(limitBreakVote([0, 0, 0, 3]).value).toBe(0);
    // 0이 아닌 표끼리 갈리면 다수결 그대로
    expect(limitBreakVote([0, 0, 0, 0, 2, 3]).value).toBe(0);
  });
});

describe('진단 로그', () => {
  const info = {
    id: 7,
    width: 720,
    height: 1680,
    area: { x: 0, y: 67, width: 720, height: 1613 },
    areaFrom: 'candidate',
    profileId: 'portrait-9x16@0.446',
    kind: 'support-list',
    layout: null,
    list: null,
    scroll: null,
  } as unknown as FrameInfo;

  it('프레임 한 줄: 숫자·id만(그림·픽셀 없음)', () => {
    const line = frameLogLine(info, 412.6, {
      x: 0,
      y: 0,
      width: 720,
      height: 1680,
      fullWidth: 1080,
      fullHeight: 2520,
      held: 2,
    });
    expect(line).toBe(
      'UmaCapture frame id=7 kind=support-list profile=portrait-9x16@0.446 size=720x1680 area=0,67,720x1613 from=candidate ms=413 native=0,0,720x1680/1080x2520 held=2',
    );
    expect(frameLogLine(info, 10)).not.toContain('native=');
  });

  it('파이프라인: 끄면 인식기에 debug가 없고, 켜면 프레임당 줄 수를 제한한다', async () => {
    const seen: (((l: string) => void) | undefined)[] = [];
    const registry = createRecognizerRegistry();
    registry.register('noisy', () => ({
      id: 'noisy',
      kinds: ['owned-cards'],
      async recognize(_f, ctx) {
        seen.push(ctx.debug);
        for (let i = 0; i < DEBUG_LINES_PER_FRAME + 8; i++) ctx.debug?.(`UmaCapture card n=${i}`);
        return [];
      },
    }));
    const port = {
      ingest: async () => ({ ...info, kind: 'owned-cards' }) as FrameInfo,
      release: async () => {},
      reset: async () => {},
    } as never;
    const run = async (on: boolean) => {
      const lines: string[] = [];
      let enabled = on;
      const p = createCapturePipeline({
        source: arraySource([solid(10), solid(200)], { intervalMs: 1000 }),
        analyzer: port,
        profiles: [],
        registry,
        sampler: { fps: 3, skipSimilar: false },
        debug: () => (enabled ? (l) => lines.push(l) : null),
        onEvent: () => {},
      });
      await p.run();
      enabled = false;
      return lines;
    };
    expect(await run(false)).toEqual([]);
    expect(seen.every((d) => d === undefined)).toBe(true);
    const lines = await run(true);
    // 두 프레임 × (상한 줄 + 남은 개수 한 줄)
    expect(lines).toHaveLength(2 * (DEBUG_LINES_PER_FRAME + 1));
    expect(lines.filter((l) => l.includes('more=8'))).toHaveLength(2);
  });
});
