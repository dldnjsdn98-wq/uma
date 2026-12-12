/**
 * 합성 녹화로 화면 인식 정확도 하한을 지킨다(T04 회귀 방지). 전체 표는 `measure` 스크립트로 본다.
 * 실제 게임 화면이 아니라 합성 기준이다. 인자 OCR은 한글 글꼴이 있는 환경에서만 돈다.
 */
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  captureScenarios,
  detailFrame,
  factorDictionary,
  supportNames,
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
  readTemplates,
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

    /**
     * 서포트 상세 카드명 교차 확인(CAP-04): 그림 대조가 약하거나(흐림 + 절반 가림) 템플릿에 없는 카드도
     * 칭호·이름으로 찾고, 같은 캐릭터의 다른 의상(연속 3장씩)을 칭호로 가린다. 다른 카드로 정하는 일은 없다.
     */
    describe('서포트 상세 카드명(OCR)', () => {
      const names = supportNames();
      const list = [...names].map(([id, v]) => ({ id, ...v }));
      const tmpl = new Set(readTemplates('supports').map((t) => t.id));
      const byChar = new Map<string, string[]>();
      for (const s of list)
        if (s.title && tmpl.has(s.id)) byChar.set(s.name, [...(byChar.get(s.name) ?? []), s.id]);
      const multi = [...byChar.values()]
        .filter((v) => v.length >= 3)
        .slice(0, 2)
        .flatMap((v) => v.slice(0, 3));
      const single = list
        .filter((s) => s.title && tmpl.has(s.id) && !multi.includes(s.id))
        .filter((_, i) => i % 17 === 3)
        .slice(0, 4);
      const items = [...multi.map((id) => list.find((s) => s.id === id)!), ...single].map(
        (s, i) => ({ ...s, limitBreak: i % 5 }),
      );
      const run = async (art: 'degraded' | 'none', W: number, H: number) => {
        const frames = items.flatMap((it, i) =>
          [0, 1].map(
            (k) => () =>
              detailFrame(sharp, it, { W, H, post: { jpeg: 75 }, seed: 50 + i * 2 + k, art }),
          ),
        );
        const r = await runFrames(frames, { ocr, supportNames: list });
        const tops = finalCandidates(r.events, 'supports').map((c) => c.alternatives[0]?.id);
        return {
          ok: items.filter((t) => tops.includes(t.id)).length,
          wrong: tops.filter((id) => !items.some((t) => t.id === id)).length,
        };
      };
      it('흐리고 가린 그림(720×1280): 90% 이상, 오답 0', async () => {
        const r = await run('degraded', 720, 1280);
        expect(r.ok / items.length).toBeGreaterThanOrEqual(0.9);
        expect(r.wrong).toBe(0);
      }, 240_000);
      it('템플릿에 없는 그림(540×960): 글자만으로 80% 이상, 오답 0', async () => {
        const r = await run('none', 540, 960);
        expect(r.ok / items.length).toBeGreaterThanOrEqual(0.8);
        expect(r.wrong).toBe(0);
      }, 240_000);
    });
  });
});
