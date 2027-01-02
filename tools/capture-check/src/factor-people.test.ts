/**
 * 인자 상세(계승 탭)의 줄을 본인과 계승 근원으로 나누기. 실기기 태블릿 캡처 두 장(본인의 위쪽, 본인의 끝과 부모)을 겹친 줄로
 * 이어 긴 목록을 만들고, 그 안을 스크롤한 화면으로 읽는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadScreenProfiles, type RecognitionEvent } from '@uma/capture';
import { buildFactorCatalog, normalizeFactorName } from '@uma/domain/factors';
import type { CaptureScenario } from '../../../fixtures/capture/screens.mjs';
import type { NormRect } from '@uma/schema/capture';
import { hasKoreanFont, nodeOcr, ROOT, runFrames } from './harness.ts';

const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
interface Row {
  name: string;
  stars: number;
}
const truth = json('fixtures/capture/tablet/truth-125.json').factors as Record<
  string,
  { own: Row[]; parent?: Row[] }
>;
const TOP = truth['tablet_factor_top.jpg']!.own;
const REST = truth['tablet_factor_parent.jpg']!;
const SELF = [...TOP, ...REST.own.slice(2)];
const factorNames = buildFactorCatalog({
  skills: json('packages/data/generated/skills/index.json').items,
  details: json('packages/data/generated/factor-details.json').items,
  catalog: json('packages/data/generated/factor-catalog.json'),
}).names();

type Screen = Awaited<ReturnType<CaptureScenario['frames'][number]>>;

/** 캡처(1904×3040)를 폭 952로 줄인 화면에서 목록이 보이는 자리와, 두 캡처가 이어지는 세로 거리 */
const W = 952;
const CLIP = { top: 690, bottom: 1318 };
const JOIN = 541;

async function load(file: string, width = W): Promise<Screen> {
  const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture', file))
    .resize({ width })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

type Factor = Extract<RecognitionEvent, { type: 'factor' }>;
const latest = (events: readonly RecognitionEvent[]) => {
  const m = new Map<string, Factor>();
  for (const e of events) if (e.type === 'factor') m.set(e.key, e);
  return [...m.values()];
};
/** 사람마다 [역할, 카드, 줄 순서의 인자]. 같은 칸을 두 번 읽었으면 하나로 */
const people = (events: readonly RecognitionEvent[]) => {
  const out = new Map<
    string,
    { role: string; cardId: string | null; cells: Map<number, Factor> }
  >();
  for (const f of latest(events)) {
    const o = f.owner!;
    const p = out.get(o.id) ?? { role: o.role, cardId: o.cardId, cells: new Map() };
    p.cells.set(o.row * 2 + o.column, f);
    out.set(o.id, p);
  }
  return [...out.values()].map((p) => ({
    role: p.role,
    cardId: p.cardId,
    rows: [...p.cells].sort((a, b) => a[0] - b[0]).map(([, f]) => f),
  }));
};
/** 별은 모두 맞아야 하고, 이름은 테서랙트가 틀리는 것이 있어 맞은 수로 본다 */
function expectRows(got: readonly Factor[], want: readonly Row[], names: number) {
  expect(got.map((f) => f.stars)).toEqual(want.map((r) => r.stars));
  const same = got.filter(
    (f, i) => normalizeFactorName(f.name ?? '') === normalizeFactorName(want[i]!.name),
  );
  expect(same.length, got.map((f) => f.name).join(' | ')).toBeGreaterThanOrEqual(names);
}

describe.skipIf(!hasKoreanFont)('인자 상세: 본인과 계승 근원 나누기', () => {
  const ocr = nodeOcr();
  let top: Screen;
  let rest: Screen;
  beforeAll(async () => {
    [top, rest] = [
      await load('tablet/tablet_factor_top.jpg'),
      await load('tablet/tablet_factor_parent.jpg'),
    ];
  });
  afterAll(() => ocr.dispose());

  /** 목록을 y만큼 내린 화면(0 = 맨 위, JOIN = 둘째 캡처) */
  const scrolled = (y: number): Screen => {
    const data = new Uint8ClampedArray(top.data);
    const line = W * 4;
    for (let row = CLIP.top; row < CLIP.bottom; row++) {
      const src = row + y;
      // 첫 캡처의 아래 끝은 반쯤 잘린 줄이라 조금 앞에서 둘째 캡처로 넘어간다
      const from = src < CLIP.bottom - 60 ? top : rest;
      const s = from === top ? src : src - JOIN;
      data.set(from.data.subarray(s * line, (s + 1) * line), row * line);
    }
    return { ...top, data };
  };
  const run = (frames: Screen[]) =>
    runFrames(
      frames.map((f) => async () => f),
      { ocr, factorNames, profiles: loadScreenProfiles(), sampler: { skipSimilar: false } },
    );
  const slow = (from: number, to: number, step = 60) =>
    Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => scrolled(from + i * step));

  it('천천히 내리면 본인 18개와 계승 근원을 나누고, 초상으로 카드를 안다', async () => {
    const got = people((await run([scrolled(0), scrolled(0), ...slow(0, 540), rest, rest])).events);
    expect(got.map((p) => [p.role, p.cardId])).toEqual([
      ['self', '111601'],
      ['ancestor', '110001'],
    ]);
    expectRows(got[0]!.rows, SELF, 18);
    // 본인의 인자는 모두 충돌 없이 두 표 이상이라 검토 목록에서 저절로 골라진다
    expect(got[0]!.rows.filter((f) => f.conflict || f.votes.name < 2)).toEqual([]);
    for (const f of got[0]!.rows) expect(f.votes.total).toBeLessThanOrEqual(6);
    expectRows(got[1]!.rows, REST.parent!.slice(0, got[1]!.rows.length), 6);
    expect(got[1]!.rows.length).toBeGreaterThanOrEqual(12);
  }, 120_000);

  it('빠르게 넘겨 스크롤이 끊겨도 겹친 줄로 잇는다', async () => {
    const twice = (y: number) => [scrolled(y), scrolled(y), scrolled(y)];
    const got = people((await run([...twice(0), ...twice(330), rest, rest, rest])).events);
    expect(got.map((p) => p.role)).toEqual(['self', 'ancestor']);
    expectRows(got[0]!.rows, SELF, 15);
  }, 120_000);

  /**
   * 둘째 캡처(본인의 끝과 부모의 첫머리)와 줄의 자리가 똑같고 인자만 다른 화면: 부모의 끝과 그다음 사람의 첫머리를 보던
   * 것이다. [받는 칸, 가져올 칸]이고 칸은 [줄의 가운데 y, 열]
   */
  const otherPeople = (): Screen => {
    const ROWS = { tail: [733, 803], parent: [992, 1062, 1132, 1202, 1272] } as const;
    const [a, b] = ROWS.tail;
    const [green, jbc, junior, focus, prank] = ROWS.parent;
    const swaps = [
      [a, 0, prank, 0],
      [a, 1, junior, 0],
      [b, 0, junior, 0],
      [b, 1, jbc, 1],
      [green, 1, jbc, 0],
      [jbc, 0, junior, 1],
      [junior, 1, focus, 0],
      [focus, 0, focus, 1],
      [focus, 1, prank, 0],
      [prank, 0, prank, 1],
      [prank, 1, green, 1],
    ] as const;
    const data = new Uint8ClampedArray(rest.data);
    const x = (column: number) => 214 + 329 * column;
    for (const [y, column, fromY, from] of swaps)
      for (let dy = -24; dy <= 36; dy++) {
        const s = ((fromY + dy) * W + x(from)) * 4;
        data.set(rest.data.subarray(s, s + 318 * 4), ((y + dy) * W + x(column)) * 4);
      }
    return { ...rest, data };
  };

  it('부모를 보다 본인으로 단숨에 올려도 부모의 줄에 본인의 줄을 잇지 않는다(D506)', async () => {
    const other = otherPeople();
    const up = slow(0, 420).reverse();
    // 우리 창이 찍히지 않은 화면이다(단일 앱 공유)
    const { events } = await run([other, other, other, scrolled(JOIN - 84), ...up, scrolled(0)]);
    const self = people(events).filter((p) => p.role === 'self');
    expect(self).toHaveLength(1);
    expectRows(self[0]!.rows, SELF, 17);
    const strangers = ['장난은 끝이야!', '전 일본 주니어 우준', '도쿄 대상전'];
    const seen = latest(events).filter((f) => strangers.includes(f.name ?? ''));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((f) => f.owner!.role === 'self')).toEqual([]);
  }, 120_000);

  it.each([20, 160, 360])(
    '우리 창이 없는 화면에서도 같은 사람을 스크롤하면 구간이 나뉘지 않는다(한 번에 %dpx, D506)',
    async (step) => {
      const down = slow(0, 540, step);
      const { events } = await runFrames(
        [scrolled(0), ...down, ...down.toReversed()].map((f) => async () => f),
        { ocr: null, profiles: loadScreenProfiles(), sampler: { skipSimilar: false } },
      );
      const rows = latest(events);
      expect(rows.length).toBeGreaterThanOrEqual(SELF.length);
      expect(new Set(rows.map((f) => f.key.split(':')[1]))).toEqual(new Set(['s1']));
    },
    120_000,
  );

  /**
   * 우리 패널을 편 채 보는 화면(D369): 처음 뜨는 자리(PanelPlace.kt, 게임 폭의 0.86배)에 불투명한 패널을 그린다.
   * bottom을 주면 그만큼 아래로 늘린 패널이다(사용자가 끌어서 키움)
   */
  const panelAt = (u: number, H: number, bottom = H / 2 - 0.115 * u): NormRect => {
    const y = 0.41 * u;
    return [0.5 - (0.86 * u) / W / 2, y / H, (0.86 * u) / W, (bottom - y) / H];
  };
  const paint = (s: Screen, [x, y, w, h]: NormRect): Screen => {
    const data = new Uint8ClampedArray(s.data);
    for (let j = Math.round(y * s.height); j < Math.round((y + h) * s.height); j++)
      for (let i = Math.round(x * W); i < Math.round((x + w) * W); i++)
        // 글자처럼 얼룩을 넣는다: 멈춰 있는 패널 글자가 스크롤 추정을 붙잡는지도 본다
        data.set(
          (i >> 2) % 5 === 0 && (j >> 3) % 3 === 0 ? [220, 230, 225, 255] : [36, 46, 32, 255],
          (j * W + i) * 4,
        );
    return { ...s, data };
  };
  const underPanel = (frames: Screen[], panel: NormRect) =>
    runFrames(
      frames.map((f) => async () => paint(f, panel)),
      {
        ocr,
        factorNames,
        profiles: loadScreenProfiles(),
        sampler: { skipSimilar: false },
        occlusions: [panel],
      },
    );

  it('처음 자리의 패널을 편 채 내려도 새 줄을 읽는다(D369)', async () => {
    const H = top.height;
    const panel = panelAt((H * 9) / 16, H);
    const r = await underPanel([scrolled(0), scrolled(0), ...slow(0, 540), rest, rest], panel);
    expect(new Set(r.kinds)).toEqual(new Set(['factor-detail']));
    const got = people(r.events);
    expect(got.map((p) => p.role)).toEqual(['self', 'ancestor']);
    expectRows(got[0]!.rows, SELF, 18);
  }, 120_000);

  it('패널을 편 실제 화면: 인자 상세로 알고, 보이는 줄만 읽는다(D369, APK 148)', async () => {
    const real = json('fixtures/capture/tablet/truth-148.json') as {
      occlusions: Record<string, NormRect>;
      factors: Record<string, Partial<Record<'own' | 'parent' | 'unknownOwner', Row[]>>>;
    };
    const panels = ['bubble', 'panel'].map((k) => real.occlusions[k]!);
    // 기기가 처리하는 크기(폭 720)
    for (const [file, sure] of [
      ['tablet_factor148_panel_mid.jpg', ['스태미나', '중거리']],
      ['tablet_factor148_panel_end.jpg', ['모든 거리 제패', '건투', '실전 단련형', '재충전']],
    ] as const) {
      const shot = await load(`tablet/${file}`, 720);
      const r = await runFrames(
        [0, 1, 2].map(() => async () => shot),
        {
          ocr,
          factorNames,
          profiles: loadScreenProfiles(),
          sampler: { skipSimilar: false },
          occlusions: panels,
        },
      );
      expect(new Set(r.kinds), file).toEqual(new Set(['factor-detail']));
      const t = real.factors[file]!;
      const stars = new Map(
        [...(t.own ?? []), ...(t.parent ?? []), ...(t.unknownOwner ?? [])].map((x) => [
          x.name,
          x.stars,
        ]),
      );
      // 애매하다고 표시한 이름은 저장에 들어가지 않으므로 확실한 것만 본다
      const read = latest(r.events).filter((f) => f.name && !f.conflict);
      expect(read.map((f) => f.name).sort(), file).toEqual([...sure].sort());
      for (const f of read) expect(f.stars, f.name!).toBe(stars.get(f.name!));
    }
  }, 120_000);

  it('목록까지 덮은 패널이면 보이는 줄로 스크롤을 따라가고, 덮인 줄은 지어내지 않는다(D369)', async () => {
    const H = top.height;
    const panel = panelAt((H * 9) / 16, H, 960);
    const r = await underPanel([scrolled(0), scrolled(0), ...slow(0, 540), rest, rest], panel);
    expect(new Set(r.kinds)).toEqual(new Set(['factor-detail']));
    const names = latest(r.events).map((f) => f.name);
    const known = new Set([...SELF, ...REST.parent!].map((x) => normalizeFactorName(x.name)));
    const own = SELF.slice(8).map((x) => normalizeFactorName(x.name));
    const read = new Set(names.map((n) => normalizeFactorName(n ?? '')));
    // 아래에서 올라온 줄은 읽고, 화면에 없는 이름은 없다
    expect(own.filter((n) => read.has(n)).length).toBeGreaterThanOrEqual(8);
    expect([...read].filter((n) => n && !known.has(n))).toEqual([]);
    // 스크롤을 놓치면 같은 줄을 여러 번 새 줄로 센다
    expect(names.length).toBeLessThanOrEqual(SELF.length + REST.parent!.length);
  }, 120_000);

  describe('초상과 윗줄을 덮은 패널(D492)', () => {
    /** 목록의 아래쪽 두세 줄만 남긴다 */
    const under = (height: number): NormRect => [0.13, 0.17, 0.8, height];
    const covering = async (panel: NormRect, open: Screen[], covered: Screen[]) => {
      let shown: NormRect[] = [];
      const r = await runFrames(
        [
          ...open.map((f) => async () => f),
          ...covered.map((f) => async () => {
            shown = [panel];
            return paint(f, panel);
          }),
        ],
        {
          ocr,
          factorNames,
          profiles: loadScreenProfiles(),
          sampler: { skipSimilar: false },
          occlusions: () => shown,
        },
      );
      expect(new Set(r.kinds)).toEqual(new Set(['factor-detail']));
      return latest(r.events);
    };
    const segments = (rows: Factor[]) => new Set(rows.map((f) => f.key.split(':')[1]));

    // 0.6: 줄의 모양과 간격이 같아 다른 사람의 목록이 스크롤로도 설명된다
    it.each([
      ['본인', 0, 0.53],
      ['본인', 0, 0.6],
      ['부모', 180, 0.53],
      ['부모', 180, 0.6],
    ])(
      '%s의 줄을 보다 다른 개체로 넘기면 새 구간이고, 앞 개체에 붙이지 않는다(내린 거리 %d, 패널 높이 %s)',
      async (_who, y, height) => {
        const next = await load('tablet/tablet_factor153_mid.jpg');
        const at = scrolled(y);
        const got = await covering(
          under(height),
          [scrolled(0), ...slow(0, y)],
          [at, at, next, next, next],
        );
        expect(segments(got)).toEqual(new Set(['s1', 's2']));
        const known = new Set([...SELF, ...REST.parent!].map((x) => normalizeFactorName(x.name)));
        const [before, after] = ['s1', 's2'].map((s) =>
          got.filter((f) => f.key.includes(`:${s}:`)),
        );
        expect(
          before!.map((f) => normalizeFactorName(f.name ?? '')).filter((n) => n && !known.has(n)),
        ).toEqual([]);
        expect(after!.length).toBeGreaterThanOrEqual(2);
        for (const { owner } of after!) {
          expect(owner).toMatchObject({ role: 'unknown', cardId: null });
          expect(owner!.self).toBeUndefined();
        }
      },
      120_000,
    );

    it('같은 개체를 스크롤만 하면 구간이 하나다', async () => {
      const got = await covering(
        under(0.53),
        [scrolled(0), scrolled(0)],
        [...slow(0, 540), rest, rest],
      );
      expect(segments(got)).toEqual(new Set(['s1']));
      expect(got.filter((f) => f.owner!.role === 'unknown')).toEqual([]);
    }, 120_000);

    it('한 번에 여러 줄 내려 구간이 끊기고 본인의 끝줄은 이름이 가리면, 그 두 칸만 모르는 줄이고 앞 사람에게 붙이지 않는다(D494)', async () => {
      const got = await covering(
        under(0.5),
        [0, 180, 360, JOIN].map(scrolled),
        [0, 330, 330].map(scrolled),
      );
      const last = got.filter((f) => f.key.includes(':s3:'));
      const tail = last.filter((f) => f.owner!.role !== 'ancestor');
      // 본인의 끝줄: 이름이 가려 별만 읽혔다
      expect(tail.map((f) => [f.name, f.stars !== null])).toEqual(Array(2).fill([null, true]));
      expect(new Set(tail.map((f) => `${f.owner!.role} ${f.owner!.row}`))).toEqual(
        new Set(['unknown 0']),
      );
      // 아래 부모의 줄은 이름으로 이어진다
      const parent = got.find((f) => f.key.includes(':s1:') && f.owner!.role === 'ancestor');
      const rest = last.filter((f) => f.owner!.role === 'ancestor');
      expect(new Set(rest.map((f) => f.owner!.id))).toEqual(new Set([parent!.owner!.id]));
    }, 120_000);
  });

  it('중간부터 보면 본인의 줄은 모름으로 두고, 계승 근원은 가른다', async () => {
    const got = people((await run([rest, rest, rest])).events);
    expect(got.map((p) => [p.role, p.rows.length > 4]).sort()).toEqual([
      ['ancestor', true],
      ['unknown', false],
    ]);
  }, 120_000);

  it('폴드 캡처도 본인의 첫 줄과 카드를 읽는다', async () => {
    const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture/fold/fold_factor_01.jpg'))
      .resize({ width: 720 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const img = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
    const [self, ...others] = people((await run([img, img, img])).events);
    expect(others).toEqual([]);
    expect([self!.role, self!.cardId]).toEqual(['self', '110501']);
    expect(self!.rows.slice(0, 2).map((f) => [f.color, f.stars])).toEqual([
      ['blue', 2],
      ['red', 2],
    ]);
  }, 120_000);
});
