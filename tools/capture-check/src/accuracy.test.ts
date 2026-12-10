/**
 * 합성 녹화로 화면 인식 정확도 하한을 지킨다(T04 회귀 방지). 전체 표는 `measure` 스크립트로 본다.
 * 실제 게임 화면이 아니라 합성 기준이다. 인자 OCR은 한글 글꼴이 있는 환경에서만 돈다.
 */
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  captureScenarios,
  factorDictionary,
  type CaptureScenario,
} from '../../../fixtures/capture/screens.mjs';
import {
  finalCandidates,
  finalFactors,
  hasKoreanFont,
  nodeOcr,
  runFrames,
  scoreFactors,
  scoreKinds,
  scoreOwnership,
} from './harness.ts';

let scenarios: CaptureScenario[];
const by = (name: string) => scenarios.find((s) => s.name === name)!;

beforeAll(async () => {
  scenarios = await captureScenarios(sharp);
}, 60_000);

describe('합성 9:16 녹화', () => {
  it('보유 우마무스메: 판별 100%, 재현율 90% 이상, 오인식·중복 없음', async () => {
    const s = by('owned-cards');
    const r = await runFrames(s.frames);
    expect(scoreKinds(r.kinds, s.kind)).toEqual([r.kinds.length, r.kinds.length]);
    const sc = scoreOwnership('cards', finalCandidates(r.events, 'cards'), s.truth.cards!);
    expect(sc.found / sc.truth).toBeGreaterThanOrEqual(0.9);
    expect(sc.wrong).toBe(0);
    expect(sc.duplicates).toBe(0);
  }, 120_000);

  it('서포트 목록: 재현율 95% 이상, 돌파 정답 85% 이상', async () => {
    const s = by('support-list');
    const r = await runFrames(s.frames);
    const sc = scoreOwnership('supports', finalCandidates(r.events, 'supports'), s.truth.supports!);
    expect(sc.found / sc.truth).toBeGreaterThanOrEqual(0.95);
    expect(sc.wrong).toBe(0);
    const [ok, n] = sc.extra['돌파 정답']!;
    expect(ok / n).toBeGreaterThanOrEqual(0.85);
  }, 120_000);

  it('서포트 상세: 카드와 돌파를 모두 맞힌다', async () => {
    const s = by('support-detail');
    const r = await runFrames(s.frames);
    const sc = scoreOwnership('supports', finalCandidates(r.events, 'supports'), s.truth.supports!);
    expect(sc.found).toBe(sc.truth);
    expect(sc.extra['돌파 정답']).toEqual([sc.truth, sc.truth]);
  }, 120_000);

  it('그 밖의 화면: 스킬 구입·홈을 인식기에 넘기지 않는다', async () => {
    const s = by('other');
    const r = await runFrames(s.frames);
    expect(r.kinds).toEqual(s.frameKinds);
    expect(r.events.filter((e) => e.type === 'candidate' || e.type === 'factor')).toEqual([]);
  }, 60_000);

  describe.skipIf(!hasKoreanFont)('인자(OCR)', () => {
    const ocr = nodeOcr();
    afterAll(() => ocr.dispose());
    it('이름 80% 이상, 맞힌 인자의 별·색 100%', async () => {
      const s = by('factor-detail');
      const r = await runFrames(s.frames, { ocr, factorNames: factorDictionary() });
      const sc = scoreFactors('factors', finalFactors(r.events), s.truth.factors!);
      expect(sc.found / sc.truth).toBeGreaterThanOrEqual(0.8);
      expect(sc.extra['별 정답']).toEqual([sc.found, sc.found]);
      expect(sc.extra['색 정답']).toEqual([sc.found, sc.found]);
      expect(sc.duplicates).toBe(0);
    }, 180_000);
  });
});
