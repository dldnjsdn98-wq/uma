/**
 * 합성 육성 녹화로 육성 도우미 인식 정확도 하한을 지킨다(T15 회귀 방지). 전체 표는 `measure:training`.
 * 실제 게임 화면이 아니라 합성 기준이다. 글자(OCR)가 필요해 한글 글꼴이 있는 환경에서만 돈다.
 */
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { trainingScenario } from '../../../fixtures/capture/training-screens.mjs';
import { hasKoreanFont, nodeOcr } from './harness.ts';
import { runTraining, scoreTraining } from './training.ts';

const rate = ([a, b]: [number, number]) => (b ? a / b : 1);

describe.skipIf(!hasKoreanFont)('합성 육성 녹화(9:16)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it('판별·덱·HUD·이벤트·힌트 하한, 오인식 없음', async () => {
    const s = await trainingScenario(sharp, { seed: 3 });
    const lines: string[] = [];
    const run = await runTraining(s.frames, s.truth.deck, ocr, (l) => lines.push(l));
    const { rows, wrong } = scoreTraining(run, s.truth, s.frameKinds);
    expect(rate(rows['화면 판별']!)).toBe(1);
    expect(rate(rows['덱(육성마·서포트 6·부모 2)']!)).toBeGreaterThanOrEqual(8 / 9);
    expect(rate(rows['HUD 시기(턴)']!)).toBeGreaterThanOrEqual(0.9);
    expect(rate(rows['HUD 스탯 칸']!)).toBeGreaterThanOrEqual(0.9);
    expect(rate(rows['이벤트(제목 → DB)']!)).toBeGreaterThanOrEqual(5 / 6);
    expect(rate(rows['힌트 문구 → 스킬·Lv']!)).toBeGreaterThanOrEqual(5 / 6);
    expect(rate(rows['힌트 최종(스킬 화면 반영)']!)).toBeGreaterThanOrEqual(5 / 6);
    expect(rate(rows['스킬 화면 줄(이름)']!)).toBeGreaterThanOrEqual(0.8);
    expect(wrong['이벤트']).toBe(0);
    expect(wrong['HUD 턴']).toBe(0);
    // 진단 줄: 화면 종류마다 나오고, OCR 원문(한글)은 담지 않는다(숫자·id·길이만)
    for (const kind of ['hud', 'event', 'hint', 'skill', 'start'])
      expect(lines.some((l) => l.startsWith(`UmaCapture ${kind} `))).toBe(true);
    expect(lines.filter((l) => /[가-힣]/.test(l))).toEqual([]);
  }, 300_000);
});
