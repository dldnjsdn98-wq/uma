/**
 * 태블릿 실기기 프레임(APK 120, 720×1148, fixtures/capture/tablet, 정답 truth.json)으로 기본 프로필의
 * 실전 메인(D96)·스킬 획득·육성 시작 화면(D84)을 지킨다.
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
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import { buildSkillDictionary } from '@uma/domain/training';
import type { ScreenKind } from '@uma/schema/capture';
import { createFrameAnalyzer, createPooledOrbMatcher } from '@uma/vision';
import { hasKoreanFont, loadCv, nodeOcr, readTemplates, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
const profiles = loadScreenProfiles();
const truth = JSON.parse(fs.readFileSync(path.join(DIR, 'truth.json'), 'utf8')) as {
  hud: Record<string, { turnsLeft: number | null; stats: number[]; skillPt: number }>;
  skills: Record<
    string,
    { rows: { name: string | null; hintLv?: number; pt?: number; owned?: boolean }[] }
  >;
  start: Record<string, { scenario: string }>;
};
type Image = { width: number; height: number; data: Uint8ClampedArray };

async function load(name: string): Promise<Image> {
  const { data, info } = await sharp(path.join(DIR, name))
    .resize({ width: 720 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
/** 세로로 dy만큼 민 목록(스크롤 도중 멈춘 화면): 목록 상자 안만 민다 */
function scrolled(img: Image, dy: number): Image {
  const out = { ...img, data: new Uint8ClampedArray(img.data) };
  const line = img.width * 4;
  for (let y = 421; y < 866 - dy; y++)
    out.data.set(img.data.subarray((y + dy) * line, (y + dy + 1) * line), y * line);
  return out;
}

async function run(imgs: Image[], ocr: ReturnType<typeof nodeOcr>): Promise<RecognitionEvent[]> {
  const { cv } = await loadCv();
  const matcher = createPooledOrbMatcher(cv);
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  await createCapturePipeline({
    source: arraySource(
      imgs.map((i) => async () => i),
      { intervalMs: 400 },
    ),
    analyzer: localAnalyzer(
      createFrameAnalyzer({ matcher, templates: async (k) => readTemplates(k) }),
    ),
    profiles,
    registry,
    ocr,
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  matcher.dispose();
  return events;
}
type Of<T extends RecognitionEvent['type']> = Extract<RecognitionEvent, { type: T }>;
const last = <T extends RecognitionEvent['type']>(events: RecognitionEvent[], type: T) =>
  events.findLast((e): e is Of<T> => e.type === type)!;

const KINDS: Record<string, ScreenKind> = {
  tablet_owned_uma_01: 'owned-cards',
  tablet_skill_top: 'training-skills',
  tablet_skill_bottom: 'training-skills',
  tablet_start: 'training-start',
  tablet_training_menu: 'training-hud',
  tablet_hud_race: 'training-hud',
  tablet_event_scenario: 'training-event',
  tablet_event_support_r: 'training-event',
  tablet_event_support_sr: 'training-event',
  tablet_panel_event_open: 'training-event',
  tablet_island_plan: 'other',
  ...Object.fromEntries(
    ['02', '04', '05', '06', '09', '10', '12_bubble'].map((n) => [
      `tablet_hud_left${n}`,
      'training-hud' as const,
    ]),
  ),
};

describe('태블릿 실기기 프레임: 화면 판별', () => {
  it('화면 종류가 맞고, 실전 배치는 실전 화면에만 쓴다', async () => {
    const got: Record<string, ScreenKind> = {};
    for (const name of Object.keys(KINDS)) {
      const analyzer = createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      });
      const info = await analyzer.ingest(await load(`${name}.jpg`), { profiles, manualArea: null });
      got[name] = info.kind;
      const stat = info.layout?.regions?.['stat0'];
      if (info.kind === 'training-hud')
        expect(stat![1] > 0.7, name).toBe(name === 'tablet_hud_race');
    }
    expect(got).toEqual(KINDS);
  }, 60_000);

  it('육성 시작: 처음 자리의 패널에 가려도 서포트 상세와 헷갈리지 않는다', async () => {
    const img = await load('tablet_start.jpg');
    const { width: W, height: H } = img;
    // PanelPlace.kt의 처음 자리: 게임 폭 u의 0.86배, 위 0.41u, 아래 가운데에서 0.115u 위
    const u = Math.min(W, (H * 9) / 16);
    const y = 0.41 * u;
    const panel = { x: (W - 0.86 * u) / 2, y, w: 0.86 * u, h: H / 2 - 0.115 * u - y };
    const data = new Uint8ClampedArray(img.data);
    for (let j = Math.round(panel.y); j < Math.round(panel.y + panel.h); j++)
      for (let i = Math.round(panel.x); i < Math.round(panel.x + panel.w); i++)
        data.set([36, 46, 32, 255], (j * W + i) * 4);
    const info = await createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    }).ingest(
      { ...img, data },
      {
        profiles,
        manualArea: null,
        occlusions: [[panel.x / W, panel.y / H, panel.w / W, panel.h / H]],
      },
    );
    expect(info.kind).toBe('training-start');
  });
});

describe.skipIf(!hasKoreanFont)('태블릿 실기기 프레임: 글자·카드', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it('실전 메인: 스탯·Pt를 읽고 남은 턴은 0이다(앞 화면의 숫자는 남지 않는다, D332)', async () => {
    const w = truth.hud['tablet_hud_race.jpg']!;
    const race = await load('tablet_hud_race.jpg');
    const events = await run([await load('tablet_hud_left02.jpg'), race, race], ocr);
    const turns = events.flatMap((e) => (e.type === 'training-hud' ? [e.turnsLeft] : []));
    // 같은 화면을 다시 읽으면 값은 같고 새로 읽은 횟수(agree)만 늘어 사건이 더 나올 수 있다
    expect(turns.length).toBeGreaterThan(1);
    expect(turns[0]).toBe(2);
    expect(turns.slice(1).every((t) => t === 0)).toBe(true);
    const hud = last(events, 'training-hud');
    expect(hud.stats).toEqual(w.stats);
    expect(hud.skillPt).toBe(w.skillPt);
  }, 300_000);

  /** 화면에 남은 줄: 사건을 key로 이어 이름을 스킬 사전에 맞춘 것 */
  const dictionary = buildSkillDictionary(
    JSON.parse(
      fs.readFileSync(path.join(ROOT, 'packages/data/generated/skills/index.json'), 'utf8'),
    ).items,
  );
  /** 데이터는 '・', 정답표는 '·' */
  const dot = (s?: string | null) => s?.replace(/・/g, '·') ?? null;
  const rowsOf = (events: RecognitionEvent[]) => {
    const byKey = new Map(
      events.flatMap((e) => (e.type === 'training-skill' ? [[e.key, e] as const] : [])),
    );
    return last(events, 'training-skill-rows').rows.map((r) => {
      const e = byKey.get(r.key)!;
      return {
        rect: r.rect,
        sure: r.sure,
        name: dot(dictionary.match(r.name ?? '')?.skill.name),
        hintLv: e.hintLv,
        cost: e.cost,
        acquired: e.acquired ?? false,
      };
    });
  };
  const want = (file: string) =>
    truth.skills[file]!.rows.filter((r) => r.name).map((r) => ({
      sure: true,
      name: dot(r.name),
      hintLv: r.owned ? null : r.hintLv,
      cost: r.owned ? null : r.pt,
      acquired: r.owned ?? false,
    }));

  it('스킬 획득 맨 위: 이름·힌트 Lv·Pt·획득 완료, 줄 자리는 카드 둘레', async () => {
    const img = await load('tablet_skill_top.jpg');
    const rows = rowsOf(await run([img, img], ocr));
    expect(rows).toMatchObject(want('tablet_skill_top.jpg'));
    // 실측 카드 윗변 434·597·759(화면 높이 1148)
    for (const [i, y] of [434, 597, 759].entries())
      expect(Math.abs(rows[i]!.rect[1] * 1148 - y)).toBeLessThanOrEqual(2);
  }, 300_000);

  it('스킬 획득 맨 아래에서 시작: 줄 자리를 그림에서 맞추고, 이름이 잘린 첫 줄은 내지 않는다', async () => {
    const img = await load('tablet_skill_bottom.jpg');
    expect(rowsOf(await run([img, img], ocr))).toMatchObject(want('tablet_skill_bottom.jpg'));
  }, 300_000);

  it('목록 중간에서 멈춰도, 우리 테두리가 덜 지워져도 온전히 보이는 줄을 읽는다', async () => {
    const img = scrolled(await load('tablet_skill_top.jpg'), 60);
    // 둘째 줄 카드(65~655, 537~685) 둘레 4px 선
    for (let y = 533; y < 689; y++)
      for (let x = 61; x < 659; x++)
        if (y < 537 || y >= 685 || x < 65 || x >= 655)
          img.data.set([200, 60, 40, 255], (y * img.width + x) * 4);
    const rows = rowsOf(await run([img, img], ocr));
    expect(rows[0]).toMatchObject({ name: '반짝이는 별의 보드빌', hintLv: 3, cost: 140 });
  }, 300_000);

  it('한 번에 멀리 넘겨 이동량을 잘못 재도 앞 줄의 이름을 다른 줄에 붙이지 않는다', async () => {
    const top = await load('tablet_skill_top.jpg');
    const bottom = await load('tablet_skill_bottom.jpg');
    const rows = rowsOf(await run([top, top, top, bottom, bottom, bottom], ocr));
    expect(rows).toMatchObject(want('tablet_skill_bottom.jpg'));
  }, 300_000);

  /** '설명 생략'을 켠 화면(D190). 원본(1904×3040)을 앱이 처리하는 크기로 줄인다 */
  const loadBrief = async (file: string): Promise<Image> => {
    const { data, info } = await sharp(path.join(DIR, file))
      .resize({ width: 720, height: 1148, fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
  };
  const brief = JSON.parse(fs.readFileSync(path.join(DIR, 'truth-129.json'), 'utf8')) as {
    skills: Record<
      string,
      {
        cardHeight: number;
        rows: {
          name: string;
          hintLv: number | null;
          cost: number | null;
          cardTop: number;
          acquired?: boolean;
        }[];
      }
    >;
  };
  const wantBrief = (file: string) =>
    brief.skills[file]!.rows.map(({ name, hintLv, cost, acquired }) => ({
      name,
      sure: true,
      hintLv,
      cost,
      acquired: acquired ?? false,
    }));

  it.each(Object.keys(brief.skills))(
    "'설명 생략'을 켠 %s: 네 줄을 읽고 줄 자리가 카드와 맞는다(D190)",
    async (file) => {
      const img = await loadBrief(file);
      const rows = rowsOf(await run([img, img, img], ocr));
      const { cardHeight, rows: cards } = brief.skills[file]!;
      expect(rows).toMatchObject(wantBrief(file));
      rows.forEach(({ rect }, i) => {
        expect(Math.abs(rect[1] * 3040 - cards[i]!.cardTop), `${i}`).toBeLessThanOrEqual(8);
        expect(Math.abs(rect[3] * 3040 - cardHeight), `${i}`).toBeLessThanOrEqual(8);
      });
    },
    300_000,
  );

  it("'설명 생략'을 켠 목록이 어디서 멈춰도, 우리 테두리가 찍혀도 값을 섞지 않는다(D190)", async () => {
    const file = 'tablet_skills_brief_top.jpg';
    const top = await loadBrief(file);
    const cards = wantBrief(file);
    for (const dy of [15, 40, 65]) {
      const img = scrolled(top, dy);
      // 둘째 줄 카드 둘레에 4px 선과 '필수' 표
      const y0 = Math.round((brief.skills[file]!.rows[1]!.cardTop / 3040) * 1148) - dy;
      for (let y = y0 - 4; y < y0 + 100; y++)
        for (let x = 61; x < 659; x++)
          if (y < y0 || y >= y0 + 96 || x < 65 || x >= 655 || (y < y0 + 24 && x > 431 && x < 490))
            img.data.set([200, 60, 40, 255], (y * img.width + x) * 4);
      const rows = rowsOf(await run([img, img, img], ocr));
      // 첫 줄은 밀려서 잘리고, 셋째·넷째 줄은 온전하다
      expect(rows.length, `${dy}`).toBeGreaterThanOrEqual(3);
      expect(rows.slice(-3), `${dy}`).toMatchObject(cards.slice(1));
    }
  }, 300_000);

  it("화면을 떠나지 않고 '설명 생략'을 켜고 꺼도 다시 읽고, 앞 모양의 줄과 섞지 않는다(D190)", async () => {
    const [off, on] = [
      await load('tablet_skill_top.jpg'),
      await loadBrief('tablet_skills_brief_top.jpg'),
    ];
    const events = await run([off, off, off, on, on, on, off, off, off], ocr);
    const keys = (from: number, to: number) =>
      new Set(
        events.flatMap((e) =>
          e.type === 'training-skill' && e.at >= from * 400 && e.at < to * 400 ? [e.key] : [],
        ),
      );
    expect(rowsOf(events.filter((e) => e.at < 6 * 400))).toMatchObject(
      wantBrief('tablet_skills_brief_top.jpg'),
    );
    expect(rowsOf(events)).toMatchObject(want('tablet_skill_top.jpg'));
    expect([...keys(0, 3)].filter((k) => keys(3, 6).has(k))).toEqual([]);
  }, 300_000);

  it('육성 시작: 육성마·서포트(SSR·SR)·부모·시나리오 이름', async () => {
    const img = await load('tablet_start.jpg');
    const e = last(await run([img], ocr), 'training-start');
    expect(e.trainee[0]?.id).toBe('107702');
    // 둘째·셋째 칸은 SR(D353)
    expect(e.supports.map((s) => s[0]?.id ?? null)).toEqual([
      '30179',
      '20037',
      '20089',
      '30032',
      '30215',
      '30257',
    ]);
    expect(e.parents.map((p) => p[0]?.id)).toEqual(['110501', '100501']);
    expect(e.scenario).toBe(truth.start['tablet_start.jpg']!.scenario);
  }, 300_000);
});
