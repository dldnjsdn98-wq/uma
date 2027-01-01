/** 다시 짠 화면(`reframe.ts`)을 앱과 같은 순서로 읽고, 원본에서 읽은 값과 견준다(T24) */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { buildFactorCatalog } from '@uma/domain/factors';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  editDistance,
  loadScreenProfiles,
  localAnalyzer,
  registerDefaultRecognizers,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import {
  createFrameAnalyzer,
  createPooledOrbMatcher,
  type FeatureMatcher,
  type OcrEngine,
} from '@uma/vision';
import type { NormRect } from '@uma/schema/capture';
import { loadCv, readTemplates, ROOT } from './harness.ts';
import {
  FOLD_REROLL,
  reframe,
  TABLET,
  type Image,
  type Reframed,
  type Screen,
  type Target,
} from './reframe.ts';

const noMatch: FeatureMatcher = {
  match: async () => ({ groups: [], scale: 1, keypoints: 0 }),
  dispose() {},
};

export interface ReadOptions {
  safe?: readonly NormRect[];
  /** 화면마다 앱 패널이 덮은 자리(프레임 대비) */
  occlusions?: readonly (readonly NormRect[])[];
  /** 없으면 글자는 읽지 않는다 */
  ocr?: OcrEngine | null;
  /** 카드 그림을 대조한다 */
  cards?: boolean;
  factorNames?: readonly string[];
  frames?: number;
}

/** 화면마다 멈춘 채 몇 프레임씩 읽는다. kind = 마지막에 판정한 화면 */
export async function read(images: readonly Image[], o: ReadOptions = {}) {
  const matcher = o.cards ? createPooledOrbMatcher((await loadCv()).cv) : noMatch;
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  registerDefaultRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let kind = '';
  let shown = 0;
  await createCapturePipeline({
    source: arraySource(
      images.flatMap((image, i) =>
        Array.from({ length: o.frames ?? 4 }, () => async () => {
          shown = i;
          return image;
        }),
      ),
      { intervalMs: 400 },
    ),
    analyzer: localAnalyzer(
      createFrameAnalyzer({
        matcher,
        templates: async (k) => (o.cards ? readTemplates(k) : []),
      }),
    ),
    profiles: loadScreenProfiles(),
    registry,
    ocr: o.ocr ?? null,
    areaCandidates: () => o.safe ?? [],
    occlusions: () => o.occlusions?.[shown] ?? [],
    recognizer: o.factorNames ? { factorNames: o.factorNames } : {},
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
    onFrame: (info) => (kind = info.kind),
  }).run();
  matcher.dispose();
  return { kind, values: valuesOf(events) };
}

/** 자리 이름 → 읽은 값. 못 읽은 것은 null */
export type Values = Record<string, string | number | null>;

const letters = (s: string | null | undefined) => s?.replace(/[^가-힣A-Za-z0-9]/g, '') || null;

/** 의욕은 앞의 화살표가 글자로 섞이고 '상'을 '싱'으로 읽기도 한다. 최상과 최악은 한 자 차이라 닮은 것으로 고르지 않는다 */
const moodOf = (s: string | null) => {
  const word = letters(s)?.slice(-2).replace('싱', '상') ?? '';
  return ['최상', '양호', '보통', '저조', '최악'].find((m) => m === word) ?? null;
};

function valuesOf(events: readonly RecognitionEvent[]): Values {
  const v: Values = {};
  for (const e of events)
    switch (e.type) {
      case 'candidate':
        v[`card ${e.alternatives[0]!.id}`] = 1;
        break;
      case 'factor':
        if (e.name) v[`factor ${e.name}`] = e.stars;
        break;
      case 'factor-reroll':
        v.round = e.round;
        for (const r of e.rows) v[`row ${r.index}`] = r.name && `${r.name} ${r.stars}`;
        break;
      case 'training-hud':
        e.stats.forEach((x, i) => (v[`stat${i}`] = x));
        v.pt = e.skillPt;
        v.turns = e.turnsLeft;
        v.hp = e.energy;
        v.mood = moodOf(e.moodText);
        v.date = letters(e.dateText);
        v.goal = letters(e.goal?.text);
        break;
      case 'training-menu':
        v.selected = e.selected;
        e.gains.forEach((x, i) => (v[`gain${i}`] = x));
        v.gainPt = e.skillPt;
        v.fail = e.failRate;
        v.partners = e.partners?.length ?? null;
        v.island = e.island?.gain ?? null;
        break;
      case 'training-event':
        v.title = letters(e.title);
        v.choices = e.choices.length;
        e.choices.forEach((c, i) => (v[`choice${i}`] = letters(c)));
        break;
      case 'training-hint':
        v[`hint ${letters(e.text)}`] = 1;
        break;
      case 'training-skill':
        if (e.name)
          v[`skill ${letters(e.name)}`] = `Lv ${e.hintLv} ${e.cost}${e.acquired ? ' 획득' : ''}`;
        break;
      case 'training-skill-rows':
        // 앞에서 읽었어도 마지막 사건에 없으면 모르는 것이다
        v.skillPt = e.skillPt ?? null;
        break;
      case 'training-start':
        [e.trainee, ...e.supports, ...e.parents].forEach(
          (a, i) => (v[`slot${i}`] = a[0]?.id ?? null),
        );
        v.scenario = letters(e.scenario);
    }
  return v;
}

export interface Compared {
  same: number;
  /** 원본에서는 읽었는데 못 읽은 것 */
  missing: string[];
  /** 원본과 다르게 읽은 것 */
  wrong: string[];
}

/** 글자는 같은 화면을 다시 읽어도 한두 자가 달라진다(앱도 사전에서 가장 닮은 것을 찾는다) */
const similar = (a: string, b: string) =>
  1 - editDistance(a, b) / Math.max(a.length, b.length) >= 0.7;
/** 이름이 글자 인식 결과인 것(힌트 문구, 스킬)만 닮은 것을 찾는다. 카드 id와 사전의 인자 이름은 똑같아야 한다 */
const nearKey = (k: string, got: Values): string => {
  const [, kind, text] = /^(hint|skill) (.+)$/.exec(k) ?? [];
  const same = (g: string) => g.startsWith(`${kind} `) && similar(g.slice(kind!.length + 1), text!);
  return (text && Object.keys(got).find(same)) || k;
};
/** 체력은 막대 길이로 재어 크기가 바뀌면 1이 달라질 수 있다 */
const alike = (k: string, g: Values[string], w: Values[string]) =>
  (k === 'hp' && Math.abs(Number(g) - Number(w)) <= 1 && g !== null) ||
  (/^(title|choice|date|goal|scenario)/.test(k) && !!g && similar(String(g), String(w)));

export function compare(want: Values, got: Values): Compared {
  const out: Compared = { same: 0, missing: [], wrong: [] };
  for (const [k, w] of Object.entries(want)) {
    if (w === null) continue;
    const g = got[k] ?? got[nearKey(k, got)] ?? null;
    if (g === w || alike(k, g, w)) out.same++;
    else if (g === null) out.missing.push(k);
    else out.wrong.push(`${k}: ${w} → ${g}`);
  }
  return out;
}

/** 게임 영역의 화면비. notch·bar는 게임 폭에 대한 비율(폴드의 상태 표시줄 자리는 0.094) */
export const TARGETS: Record<string, Target> = {
  '16:9': { aspect: 9 / 16 },
  '18:9': { aspect: 9 / 18 },
  '19.5:9': { aspect: 9 / 19.5 },
  '20:9 노치': { aspect: 9 / 20, notch: 0.09 },
  '20:9 노치·막대': { aspect: 9 / 20, notch: 0.09, bar: 0.13 },
  '21:9': { aspect: 9 / 21 },
  '태블릿 0.63': { aspect: 1904 / 3040 },
  '태블릿 4:3': { aspect: 3 / 4 },
  '펼친 폴드 0.90': { aspect: 0.9 },
};
/** 접은 폴드: 위의 101px은 상태 표시줄 자리다 */
export const FOLD: Target = { aspect: 1080 / 2419, notch: 101 / 1080 };

/**
 * 라이트 패널을 이벤트 제목과 선택지 사이에 칠한다. up = 패널의 아래 끝이 게임 영역의 가운데에서 얼마나 위인지(열 폭 대비).
 * 앱이 처음 두는 자리는 0.115(`PanelPlace.first`)이고, 아래에 단추 막대가 있거나 사용자가 옮기면 더 위다
 */
function withPanel({ image, safe }: Reframed, up: number): { image: Image; panel: NormRect } {
  const { width: w, height: h } = image;
  const [, top, , tall] = safe[0] ?? [0, 0, 1, 1];
  const u = Math.min(w, (tall * h * 9) / 16);
  const [x0, x1] = [w * 0.07, w * 0.93].map(Math.round) as [number, number];
  const y0 = Math.round(top * h + u * 0.41);
  const y1 = Math.round((top + tall / 2) * h - u * up);
  const data = new Uint8ClampedArray(image.data);
  for (let y = y0; y < y1; y++) data.fill(255, (y * w + x0) * 4, (y * w + x1) * 4);
  return { image: { ...image, data }, panel: [x0 / w, y0 / h, (x1 - x0) / w, (y1 - y0) / h] };
}

/** 라이트 패널을 펴 둔 채 읽은 값과, 패널이 없을 때와의 차이. away = 그 뒤에 패널을 치운다 */
export async function readUnderPanel(
  s: Shot,
  target: Target,
  up: number,
  ocr: OcrEngine | null,
  away = false,
) {
  const made = await reframe(s.file, s.screen, target);
  const { image, panel } = withPanel(made, up);
  const want = await read([made.image], { ocr, safe: made.safe });
  // 치운 직후의 프레임에는 창이 아직 찍혀 있다
  const images = away ? [image, image, image, image, image, ...Array(4).fill(made.image)] : [image];
  const got = await read(images, {
    ocr,
    safe: made.safe,
    occlusions: images.map((_, i) => (i < 4 ? [panel] : [])),
    ...(away && { frames: 1 }),
  });
  return { kind: got.kind, ...compare(want.values, got.values) };
}

interface Shot {
  file: string;
  screen: Screen;
}
export interface Case {
  name: string;
  /** 이어서 보는 화면들의 묶음 */
  runs: Shot[][];
  cards?: boolean;
  /** 화면마다 읽을 프레임 수(기본 4). 카드 대조는 오래 걸려 줄인다 */
  frames?: number;
}
const shots = (screen: Screen, names: string): Shot[][] =>
  names.split(' ').map((n) => [{ file: `tablet/tablet_${n}.jpg`, screen }]);
/** 확인 창과 완료 창은 스킬 화면에 이어서만 읽는다 */
const confirm = (name: string): Shot[] => [
  ...shots(TABLET.skills, 'skill_top')[0]!,
  ...shots(TABLET.dialog, `${name}_confirm ${name}_done`).flat(),
];

export const CASES: Case[] = [
  {
    name: '육성 메인',
    runs: shots(
      TABLET.main,
      'hud_left04 hud_left02 hud_left05 hud_left06 hud_left09 hud_left10 hud_race',
    ),
  },
  {
    name: '훈련 메뉴',
    runs: shots(
      TABLET.menu,
      'menu143_38_power train_a_speed train_a_stamina train_b_wit train_b_guts menu143_37_speed menu143_39_wit menu143_48_speed menu132_35_guts',
    ),
  },
  {
    name: '이벤트',
    runs: shots(
      TABLET.event,
      'event_legend_dinner event_support_sr event_support_r event_scenario event_hint_hanshin hint_01 hint_02',
    ),
  },
  {
    name: '인자 계승',
    // 계승은 늘 육성 화면에 이어서 나온다
    runs: shots(TABLET.inherit, 'inherit132_3 inherit132_1 inherit132_5').map((run) => [
      ...shots(TABLET.main, 'hud_left09')[0]!,
      ...run,
    ]),
  },
  {
    name: '스킬 습득',
    runs: [
      ...shots(TABLET.skills, 'skill_top'),
      ...shots(TABLET.shortSkills, 'skill132_max skills_brief_top'),
    ],
  },
  { name: '스킬 확인·완료 창', runs: [confirm('learn143'), confirm('skill_buy')] },
  { name: '육성 시작 확인', runs: shots(TABLET.dialog, 'start'), cards: true, frames: 1 },
  { name: '인자 상세', runs: shots(TABLET.dialog, 'factor_parent factor_top') },
  { name: '보유 우마무스메', runs: shots(TABLET.owned, 'owned_uma_01'), cards: true, frames: 1 },
  {
    name: '재획득',
    runs: ['r1_1', 'r0_1', 'r4_2'].map((n) => [
      { file: `fold/fold_reroll_${n}.jpg`, screen: FOLD_REROLL },
    ]),
    frames: 3,
  },
];

const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
let factorNames: readonly string[] | null = null;
const names = () =>
  (factorNames ??= buildFactorCatalog({
    skills: json('packages/data/generated/skills/index.json').items,
    details: json('packages/data/generated/factor-details.json').items,
    catalog: json('packages/data/generated/factor-catalog.json'),
  }).names());

export async function original(file: string): Promise<Image> {
  const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture', file))
    .resize({ width: 720 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

export interface Measured extends Compared {
  /** 화면 종류가 원본과 같은 묶음 수 */
  kinds: number;
  runs: number;
}

/** 한 화면을 여러 화면비로 옮겨 읽고, 원본에서 읽은 값과 견준다. limit = 앞의 몇 묶음만 */
export async function measure(
  { name, runs, cards, frames }: Case,
  targets: readonly string[],
  ocr: OcrEngine | null,
  limit = runs.length,
): Promise<Record<string, Measured>> {
  const opts = {
    ocr,
    factorNames: names(),
    ...(cards ? { cards } : {}),
    ...(frames ? { frames } : {}),
  };
  const out = Object.fromEntries(
    targets.map((t): [string, Measured] => [
      t,
      { kinds: 0, runs: 0, same: 0, missing: [], wrong: [] },
    ]),
  );
  for (const run of runs.slice(0, limit)) {
    const want = await read(await Promise.all(run.map((s) => original(s.file))), opts);
    if (!Object.values(want.values).some((v) => v !== null))
      throw new Error(`${name}: 원본에서 읽은 값이 없다`);
    for (const t of targets) {
      const made = await Promise.all(run.map((s) => reframe(s.file, s.screen, TARGETS[t]!)));
      const got = await read(
        made.map((m) => m.image),
        { ...opts, safe: made[0]!.safe },
      );
      const c = compare(want.values, got.values);
      const m = out[t]!;
      m.runs++;
      if (got.kind === want.kind) m.kinds++;
      m.same += c.same;
      const at = path.basename(run.at(-1)!.file, '.jpg');
      m.missing.push(...c.missing.map((x) => `${at} ${x}`));
      m.wrong.push(...c.wrong.map((x) => `${at} ${x}`));
    }
  }
  return out;
}
