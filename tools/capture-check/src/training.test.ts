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
    expect(rate(rows['HUD 체력(±5)']!)).toBeGreaterThanOrEqual(0.9);
    expect(rate(rows['이벤트(제목 → DB)']!)).toBeGreaterThanOrEqual(5 / 6);
    expect(rate(rows['힌트 문구 → 스킬·Lv']!)).toBeGreaterThanOrEqual(5 / 6);
    expect(rate(rows['힌트 최종(스킬 화면 반영)']!)).toBeGreaterThanOrEqual(5 / 6);
    expect(rate(rows['스킬 화면 줄(이름)']!)).toBeGreaterThanOrEqual(0.8);
    expect(wrong['이벤트']).toBe(0);
    expect(wrong['HUD 턴']).toBe(0);
    // 보이는 줄의 자리(TRN-12): 맨 아래까지 내려 멈춘 화면에서, 확실한 줄이 실제 줄 위에 있다
    const shown = run.events.filter((e) => e.type === 'training-skill-rows').at(-1)!;
    const rowH = 0.1;
    const end = s.truth.skillRows.length * rowH + 0.03 - 0.79;
    const sure = shown.rows.filter((r) => r.sure);
    expect(shown.moving).toBe(false);
    expect(sure.length).toBeGreaterThanOrEqual(5);
    for (const r of sure) {
      const i = s.truth.skillRows.findIndex((t) => t.name === r.name);
      if (i < 0) continue; // 이름 오독은 위의 정확도가 본다
      const centre = 0.1 + 0.01 + i * rowH + 0.0425 - end;
      expect(Math.abs(r.rect[1] + r.rect[3] / 2 - centre)).toBeLessThan(0.02);
    }
    // 진단 줄: 화면 종류마다 나오고, OCR 원문(한글)은 담지 않는다(숫자·id·길이만)
    for (const kind of ['hud', 'event', 'hint', 'skill', 'start'])
      expect(lines.some((l) => l.startsWith(`UmaCapture ${kind} `))).toBe(true);
    expect(lines.filter((l) => /[가-힣]/.test(l))).toEqual([]);
  }, 300_000);
});
