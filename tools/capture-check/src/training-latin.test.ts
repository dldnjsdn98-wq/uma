/**
 * 영문 이름의 스킬(T03 D354)과 한 프레임만 보인 힌트(D352).
 * 영문 이름은 실기기 캡처의 이름 자리에 그려 넣은 '합성' 그림이다: 게임 글꼴이 아니다. 실제 화면의 영문 이름은
 * tablet.test.ts의 'Joy to the World'가 지킨다.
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
import { buildSkillDictionary, matchHintSkill, parseHintText } from '@uma/domain/training';
import { createFrameAnalyzer, type OcrEngine, type OcrLang, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const skills = buildSkillDictionary(
  JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/data/generated/skills/index.json'), 'utf8'))
    .items,
);

interface Label {
  text: string;
  /** 지울 자리와 바탕색, 글자색, 글자 크기 */
  box: { x: number; y: number; width: number; height: number };
  ground: string;
  ink: string;
  size: number;
}
/** 캡처의 한 자리를 글자로 바꾸고 앱처럼 JPEG 90을 거친 프레임 */
async function load(name: string, label?: Label): Promise<RgbaImage> {
  let s = sharp(path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`)).resize({
    width: 720,
    height: 1148,
    fit: 'fill',
  });
  if (label) {
    const { box, text, ground, ink, size } = label;
    const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><rect width="100%" height="100%" fill="${ground}"/><text x="4" y="${box.height * 0.75}" font-family="WenQuanYi Zen Hei" font-weight="bold" font-size="${size}" fill="${ink}">${safe}</text></svg>`;
    s = s.composite([{ input: Buffer.from(svg), left: box.x, top: box.y }]);
  }
  const jpeg = await sharp(await s.png().toBuffer())
    .removeAlpha()
    .jpeg({ quality: 90 })
    .toBuffer();
  const { data, info } = await sharp(jpeg)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

async function run(images: RgbaImage[], ocr: OcrEngine): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  await createCapturePipeline({
    source: arraySource(
      images.map((image) => async () => image),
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
    ocr,
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}

/** 스킬 화면(skill_top)의 둘째 줄 이름 */
const rowName = (text: string): Label => ({
  text,
  box: { x: 133, y: 604, width: 350, height: 30 },
  ground: '#eceaf1',
  ink: '#794016',
  size: 20,
});
/** 결과 창(hint_01)의 첫 줄 */
const hintLine = (name: string, up: number): Label => ({
  text: `「${name}」의 힌트 Lv이 ${up} 올랐다`,
  box: { x: 96, y: 874, width: 530, height: 34 },
  ground: '#fbf6f7',
  ink: '#ff6a1a',
  size: 22,
});
const hintsOf = (events: RecognitionEvent[]) =>
  events.flatMap((e) => (e.type === 'training-hint' ? [e] : []));

const LATIN = [
  'Shadow Break',
  'Road to Glory',
  "Queen's Lumination",
  'Never Say Never',
  'Presents from X',
  'Reversal Illusion',
  'Guiding Sea',
  '바닷바람의 Geschenk',
];

describe.skipIf(!hasKoreanFont)('영문 스킬 이름(D354, 합성)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it('스킬 화면의 영문 이름을 읽고, 다른 스킬로 읽지 않는다', async () => {
    let read = 0;
    for (const name of LATIN) {
      const image = await load('skill_top', rowName(name));
      const seen = (await run([image, image], ocr)).flatMap((e) =>
        e.type === 'training-skill' && e.name ? [skills.match(e.name)?.skill.name] : [],
      );
      // 위아래의 줄은 그대로다
      const others = ['Joy to the World', '애드・아스트라', undefined];
      const mine = seen.filter((n) => !others.includes(n));
      expect(mine.filter((n) => n !== name)).toEqual([]);
      if (mine.length) read++;
    }
    expect(read).toBeGreaterThanOrEqual(6);
  }, 120_000);

  it('힌트 문장의 영문 이름을 읽고 오른 값도 지킨다', async () => {
    let read = 0;
    for (const [i, name] of LATIN.entries()) {
      const up = (i % 5) + 1;
      const image = await load('hint_01', hintLine(name, up));
      const hints = hintsOf(await run([image, image, image], ocr));
      expect(hints.length, name).toBeLessThanOrEqual(1);
      const parsed = parseHintText(hints[0]?.text);
      const match = parsed && matchHintSkill(skills, parsed.name);
      if (!match) continue;
      expect([match.skill.name, parsed.delta]).toEqual([name, up]);
      read++;
    }
    expect(read).toBeGreaterThanOrEqual(5);
  }, 120_000);

  it('한국어 이름만 있는 화면은 영어를 켜서 다시 읽지 않는다. 기기의 엔진도 마찬가지다', async () => {
    const langs: (OcrLang | undefined)[] = [];
    const watched = (anyLang: boolean): OcrEngine => ({
      ...ocr,
      anyLang,
      recognize: (image, opts) => {
        langs.push(opts?.lang);
        return ocr.recognize(image, opts);
      },
    });
    const korean = await load('skill_buy_selected');
    const hint = await load('hint_01');
    await run([korean, korean, hint, hint], watched(false));
    expect(langs.length).toBeGreaterThan(0);
    expect(langs.filter(Boolean)).toEqual([]);
    const latin = await load('skill_top');
    await run([latin, latin], watched(true));
    expect(langs.filter(Boolean)).toEqual([]);
    await run([latin, latin], watched(false));
    expect(langs).toContain('kor+eng');
  }, 120_000);

  it('영어 데이터를 못 불러와도 한국어로 읽은 것은 그대로다', async () => {
    const broken: OcrEngine = {
      ...ocr,
      recognize: (image, opts) =>
        opts?.lang ? Promise.reject(new Error('영어 없음')) : ocr.recognize(image, opts),
    };
    const image = await load('skill_top');
    const names = (await run([image, image], broken)).flatMap((e) =>
      e.type === 'training-skill' && e.name ? [skills.match(e.name)?.skill.name] : [],
    );
    expect(names).toContain('애드・아스트라');
  }, 120_000);
});

describe.skipIf(!hasKoreanFont)('한 프레임만 보인 힌트(D352)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it.each([
    ['hint_01', '장난은 끝이야!', 5],
    ['hint_02', '두려워하지 않는 마음', 1],
    ['event_hint_hanshin', '한신 경기장○', 1],
  ])(
    '%s: 결과 창을 한 장만 봐도 힌트를 한 번 낸다',
    async (file, name, up) => {
      const [main, event] = [await load('hud_left05'), await load(file)];
      const read = (events: RecognitionEvent[]) =>
        hintsOf(events).map((h) => {
          const parsed = parseHintText(h.text)!;
          return [matchHintSkill(skills, parsed.name)?.skill.name, parsed.delta];
        });
      expect(read(await run([main, event, main], ocr))).toEqual([[name, up]]);
      // 더 오래 보여도 한 번이다
      expect(read(await run([main, event, event, event, main], ocr))).toEqual([[name, up]]);
    },
    60_000,
  );

  it('나타나는 중이던 첫 장은 다음 장이 있으면 쓰지 않는다', async () => {
    const [main, clear] = [await load('hud_left05'), await load('hint_01')];
    const fading = await load('hint_01', hintLine('장난은 끝0i아', 5));
    const hints = hintsOf(await run([main, fading, clear, clear, main], ocr));
    expect(hints).toHaveLength(1);
    expect(matchHintSkill(skills, parseHintText(hints[0]!.text)!.name)?.skill.name).toBe(
      '장난은 끝이야!',
    );
  }, 60_000);

  it('결과 창이 없는 이벤트를 한 장만 보면 힌트를 내지 않는다', async () => {
    const main = await load('hud_left05');
    for (const file of ['event_support_sr', 'event_scenario', 'event_legend_dinner']) {
      const event = await load(file);
      expect(hintsOf(await run([main, event, main], ocr)), file).toEqual([]);
    }
  }, 60_000);
});
