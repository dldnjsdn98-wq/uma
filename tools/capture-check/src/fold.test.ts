/**
 * 실기기 프레임(갤럭시 폴드 접은 화면 1080×2520·펼친 화면 1080×1200, fixtures/capture/fold, 사용자 확인)으로
 * 앱 기본 프로필(default.json)을 지킨다: 화면 판별(원본·짧은 변 720), 목록 위치, 카드·돌파(두 화면 사이 일치),
 * 육성 HUD·이벤트 글자. 접은 화면은 상단 인셋(상태 표시줄 자리, 원본 101px)이 있어 소스가 안전 영역을
 * 게임 영역 후보로 준다(T19, `areaCandidates`).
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
  registerDefaultRecognizers,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect, RgbaPixels, ScreenKind } from '@uma/schema/capture';
import { createFrameAnalyzer, createPooledOrbMatcher, type FeatureMatcher } from '@uma/vision';
import { hasKoreanFont, loadCv, nodeOcr, readTemplates, ROOT, runFrames } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/fold');
const profiles = loadScreenProfiles();
const noMatch: FeatureMatcher = {
  match: async () => ({ groups: [], scale: 1, keypoints: 0 }),
  dispose() {},
};

/** 파일 → 정답 화면 종류 */
const TRUTH: Record<string, ScreenKind> = {
  fold_owned_uma_01: 'owned-cards',
  fold_owned_uma_12: 'owned-cards',
  unfold_owned_01: 'owned-cards',
  unfold_owned_08: 'owned-cards',
  fold_owned_card_01: 'support-list',
  fold_owned_card_11: 'support-list',
  unfold_support_01: 'support-list',
  unfold_support_11: 'support-list',
  fold_factor_01: 'factor-detail',
  fold_factor_05: 'factor-detail',
  unfold_factor_01: 'factor-detail',
  unfold_factor_04: 'factor-detail',
  fold_training_21: 'training-hud',
  fold_training_22: 'training-hud',
  unfold_training_16: 'training-hud',
  fold_training_16: 'training-event',
  fold_training_30: 'training-event',
  unfold_training_10: 'training-event',
  // 대화 중(제목 띠 없음)·선택지 결과·훈련 연출·화면 전환
  fold_training_28: 'other',
  fold_training_32: 'other',
  unfold_training_06: 'other',
  unfold_training_07: 'other',
  unfold_training_09: 'other',
  unfold_training_12: 'other',
};
/** 접은 화면 안전 영역(상단 인셋 제외) */
const FOLD_SAFE: NormRect = [0, 101 / 2520, 1, 1 - 101 / 2520];
/** 한글 음절만(OCR 문장 부호·잡티 무시) */
const hangul = (s: string | null | undefined) => (s ?? '').replace(/[^가-힣]/g, '');
const candidatesFor = (name: string): NormRect[] => (name.startsWith('fold_') ? [FOLD_SAFE] : []);

async function load(
  name: string,
  shortSide?: number,
): Promise<RgbaPixels & { data: Uint8ClampedArray }> {
  let img = sharp(path.join(DIR, `${name}.jpg`));
  if (shortSide) img = img.resize({ width: shortSide });
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    width: info.width,
    height: info.height,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
  };
}

const classify = async (name: string, shortSide?: number) =>
  createFrameAnalyzer({ matcher: noMatch, templates: async () => [] }).ingest(
    await load(name, shortSide),
    { profiles, manualArea: null, areaCandidates: candidatesFor(name), diagnostics: true },
  );

describe.skipIf(!fs.existsSync(DIR))('실기기 프레임(갤럭시 폴드)', () => {
  for (const shortSide of [undefined, 720]) {
    it(`화면 판별 ${shortSide ? `(짧은 변 ${shortSide})` : '(원본)'}: 24장 모두 정답`, async () => {
      const wrong: string[] = [];
      for (const [name, want] of Object.entries(TRUTH)) {
        const info = await classify(name, shortSide);
        if (info.kind !== want)
          wrong.push(`${name}: ${info.kind} ≠ ${want} ${JSON.stringify(info.candidates?.[0])}`);
      }
      expect(wrong).toEqual([]);
    }, 120_000);
  }

  it('목록 영역이 실제 목록 패널에 놓인다(펼친 화면은 가운데 9:16 열, 접은 화면은 위·아래 기준)', async () => {
    // 실측(원본 픽셀): 펼친 화면 보유 목록 패널 x 210~870, 첫 줄 위 85, 필터 줄 위 900 / 접은 화면 위 237, 아래 2040
    const u = await classify('unfold_owned_01');
    expect(Math.abs(u.list!.x - 219)).toBeLessThanOrEqual(12);
    expect(Math.abs(u.list!.x + u.list!.width - 859)).toBeLessThanOrEqual(12);
    expect(Math.abs(u.list!.y - 85)).toBeLessThanOrEqual(12);
    expect(Math.abs(u.list!.y + u.list!.height - 895)).toBeLessThanOrEqual(12);
    const f = await classify('fold_owned_uma_01');
    expect(Math.abs(f.list!.y - 237)).toBeLessThanOrEqual(20);
    expect(Math.abs(f.list!.y + f.list!.height - 2040)).toBeLessThanOrEqual(25);
  }, 60_000);

  it('카드·돌파: 접은·펼친 화면이 같은 보유 목록을 같게 읽는다(짧은 변 720)', async () => {
    const scores = new Map<string, number>();
    const read = async (name: string) => {
      const img = await load(name, 720);
      const r = await runFrames([async () => img], {
        profiles,
        areaCandidates: candidatesFor(name),
      });
      const out = new Map<string, number | null | undefined>();
      for (const e of r.events)
        if (e.type === 'candidate') {
          out.set(e.alternatives[0]!.id, e.limitBreak);
          scores.set(`${name}:${e.alternatives[0]!.id}`, e.alternatives[0]!.score);
        }
      return out;
    };
    for (const [unfold, fold, minUnfold] of [
      // 펼친 화면 보유 말: 게임 열 폭 기준 확대(16 → 22장), 미해방 구분 띠 아래 회색 카드는 세지 않는다
      ['unfold_owned_01', 'fold_owned_uma_01', 20],
      ['unfold_owned_08', 'fold_owned_uma_12', 12],
      ['unfold_support_01', 'fold_owned_card_01', 18],
      ['unfold_support_11', 'fold_owned_card_11', 15],
    ] as const) {
      const a = await read(unfold);
      const b = await read(fold);
      expect(a.size, unfold).toBeGreaterThanOrEqual(minUnfold);
      expect(b.size, fold).toBeGreaterThanOrEqual(a.size);
      // 펼친 화면에서 찾은 카드는 접은 화면(더 많이 보임)에서도 찾는다
      const shared = [...a.keys()].filter((id) => b.has(id));
      expect(shared.length / a.size, `${unfold} ⊂ ${fold}`).toBeGreaterThanOrEqual(0.85);
      // 두 화면에서 모두 찾은(맞는) 보유 말은 대부분 자동 선택 점수(0.5) 이상이다(접은 화면 720폭, 실기기 경로)
      if (unfold === 'unfold_owned_01') {
        const auto = shared.filter((id) => (scores.get(`${fold}:${id}`) ?? 0) >= 0.5).length;
        expect(auto / shared.length, `${fold} 자동 선택`).toBeGreaterThanOrEqual(0.7);
      }
      // 돌파: 양쪽에서 읽힌 카드는 같은 값
      const both = shared.filter((id) => a.get(id) != null && b.get(id) != null);
      if (unfold.startsWith('unfold_support')) {
        expect(both.length).toBeGreaterThanOrEqual(10);
        const same = both.filter((id) => a.get(id) === b.get(id)).length;
        expect(same / both.length, `${unfold} 돌파 일치`).toBeGreaterThanOrEqual(0.9);
      }
      // 목록 끝 줄(마름모는 필터 줄 위에 보임)도 돌파를 읽는다: 접은 화면 값과 같다
      if (unfold === 'unfold_support_01')
        for (const id of ['30023', '30075', '30177', '30194'])
          expect(a.get(id) ?? 'unread', `${unfold} 끝 줄 ${id}`).toBe(b.get(id) ?? 'fold unread');
    }
  }, 300_000);
});

describe.skipIf(!fs.existsSync(DIR))(
  '실기기 프레임: 서포트 돌파(눈으로 확인한 정답표, 카드 위치 오차)',
  () => {
    const truth = (
      JSON.parse(fs.readFileSync(path.join(DIR, 'support-lb-truth.json'), 'utf8')) as {
        limitBreak: Record<string, number>;
      }
    ).limitBreak;

    /** 태블릿(APK 104 OnePlus, 720×1148 = 0.627) 배치: 펼친 화면 가운데를 0.627로 잘라 줄이고 왼쪽 제목 띠·[돌아간다]를 붙인다 */
    async function tablet(name: string): Promise<RgbaPixels> {
      const src = path.join(DIR, `${name}.jpg`);
      const k = 1148 / 1200;
      const center = await sharp(src)
        .extract({ left: 164, top: 0, width: 752, height: 1200 })
        .resize({ width: 720, height: 1148, fit: 'fill' })
        .png()
        .toBuffer();
      const band = await sharp(src)
        .extract({ left: 0, top: 0, width: 340, height: 60 })
        .resize({ width: Math.round(340 * k), height: Math.round(60 * k) })
        .png()
        .toBuffer();
      const back = await sharp(src)
        .extract({ left: 0, top: 960, width: 110, height: 100 })
        .resize({ width: Math.round(110 * k) })
        .png()
        .toBuffer();
      const buf = await sharp(center)
        .composite([
          { input: band, left: 0, top: 0 },
          { input: back, left: 0, top: Math.round(960 * k) },
        ])
        .jpeg({ quality: 90 })
        .toBuffer();
      const { data, info } = await sharp(buf)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return {
        width: info.width,
        height: info.height,
        data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
      };
    }

    /** 멈춘 화면 3프레임, 대조 결과 세로 위치에 ±noise px 오차(결정적 난수)를 넣고 돌파를 읽는다 */
    async function readLb(img: RgbaPixels, noise: number, cands: NormRect[]) {
      const { cv } = await loadCv();
      const matcher = createPooledOrbMatcher(cv);
      const port = localAnalyzer(
        createFrameAnalyzer({ matcher, templates: async (k) => readTemplates(k) }),
      );
      let seed = 7;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
      const noisy: typeof port = {
        ...port,
        match: async (...a) =>
          (await port.match(...a)).map((g) => ({ ...g, y: g.y + Math.round(rnd() * noise) })),
      };
      const registry = createRecognizerRegistry();
      registerDefaultRecognizers(registry);
      const out = new Map<string, number | null | undefined>();
      const p = createCapturePipeline({
        source: arraySource([async () => img, async () => img, async () => img], {
          intervalMs: 400,
        }),
        analyzer: noisy,
        profiles,
        registry,
        sampler: { fps: 3, skipSimilar: false },
        areaCandidates: () => cands,
        onEvent: (e) => {
          if (e.type === 'candidate') out.set(e.alternatives[0]!.id, e.limitBreak);
        },
      });
      await p.run();
      matcher.dispose();
      return out;
    }

    for (const [label, name, make] of [
      ['접은 화면 720 · card_01', 'fold_owned_card_01', (n: string) => load(n, 720)],
      ['접은 화면 720 · card_11', 'fold_owned_card_11', (n: string) => load(n, 720)],
      ['태블릿 720×1148 · support_01', 'unfold_support_01', tablet],
      ['태블릿 720×1148 · support_11', 'unfold_support_11', tablet],
    ] as const) {
      it(`${label}: 카드 위치 ±10px 오차에도 돌파가 맞다(틀린 0 없음)`, async () => {
        const img = await make(name);
        const got = await readLb(img, 10, candidatesFor(name));
        let ok = 0;
        let n = 0;
        const wrong: string[] = [];
        for (const [id, v] of got) {
          if (!(id in truth) || v == null) continue;
          n++;
          if (v === truth[id]) ok++;
          else wrong.push(`${id}:${v}≠${truth[id]}`);
        }
        expect(n, label).toBeGreaterThanOrEqual(15);
        expect(ok / n, `${label} ${wrong.join(' ')}`).toBeGreaterThanOrEqual(0.95);
      }, 300_000);
    }
  },
);

describe.skipIf(!fs.existsSync(DIR) || !hasKoreanFont)(
  '실기기 프레임(갤럭시 폴드): 육성 글자',
  () => {
    const ocr = nodeOcr();
    afterAll(() => ocr.dispose());

    const run = async (name: string) => {
      const { cv } = await loadCv();
      const matcher = createPooledOrbMatcher(cv);
      const registry = createRecognizerRegistry();
      registerTrainingRecognizers(registry);
      const img = await load(name, 720);
      const events: RecognitionEvent[] = [];
      const p = createCapturePipeline({
        source: arraySource([async () => img, async () => img, async () => img], {
          intervalMs: 400,
        }),
        analyzer: localAnalyzer(
          createFrameAnalyzer({ matcher, templates: async (k) => readTemplates(k) }),
        ),
        profiles,
        registry,
        ocr,
        sampler: { fps: 3, skipSimilar: false },
        areaCandidates: () => candidatesFor(name),
        onEvent: (e) => events.push(e),
      });
      await p.run();
      matcher.dispose();
      return events;
    };

    it('HUD: 시기·남은 턴·스탯 5종·스킬 Pt·체력', async () => {
      const want = {
        fold_training_21: { turns: 11, stats: [136, 103, 128, 79, 124], pt: 180, energy: 100 },
        fold_training_22: { turns: 11, stats: [136, 103, 128, 79, 124], pt: 180, energy: 80 },
        unfold_training_16: { turns: 8, stats: [154, 112, 150, 104, 150], pt: 223, energy: 65 },
      };
      for (const [name, w] of Object.entries(want)) {
        const hud = (await run(name)).findLast((e) => e.type === 'training-hud');
        expect(hud, name).toBeDefined();
        if (hud?.type !== 'training-hud') continue;
        expect(hud.dateText, name).toContain('데뷔');
        expect(hud.turnsLeft, name).toBe(w.turns);
        expect(hud.stats, name).toEqual(w.stats);
        expect(hud.skillPt, name).toBe(w.pt);
        expect(Math.abs((hud.energy ?? -99) - w.energy), name).toBeLessThanOrEqual(3);
        // 기분: 색 단추 위 크림색 글자(흰빛 이진화)
        expect(hangul(hud.moodText), name).toBe('보통');
      }
    }, 300_000);

    it('이벤트: 제목(띠 위 흰 글씨, 세 가지 띠 색)·선택지', async () => {
      const last = async (name: string) => {
        const e = (await run(name)).findLast((x) => x.type === 'training-event');
        if (e?.type !== 'training-event') throw new Error(`${name}: 이벤트 없음`);
        return e;
      };
      // 한글만 비교(문장 부호·띠 옆 그림 조각은 OCR마다 다르다)
      expect(hangul((await last('fold_training_16')).title)).toBe('무인도프로젝트시동');
      expect(hangul((await last('unfold_training_10')).title)).toBe('어려운일정말좋아해요');
      const trainee = await last('fold_training_30');
      expect(hangul(trainee.title)).toBe('외계인알고싶어');
      expect(trainee.choices).toEqual(['수습하는 편이 좋겠어', '중간까지는 좋았는데…']);
    }, 300_000);
  },
);
