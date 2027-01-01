/**
 * 훈련 메뉴에서 [섬 특훈]을 고른 화면(무인도): 상승량, 건설 Pt, 시설 칸의 얼굴. 상승량은 훈련과 같은 자리라 훈련 메뉴의 읽기를
 * 받아 쓴다. 시설 칸의 얼굴은 훈련 메뉴의 얼굴을 줄인 것이다. 단위는 게임 열 폭(태블릿 실측)
 */
import type { RecognitionEvent, TrainingPartner } from '@uma/schema/capture';
import { colorDistance, readGains, type Rect } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import {
  faceAt,
  newRing,
  Patch,
  seenMark,
  watchRing,
  type FaceLook,
  type Ring,
} from './training-partners.ts';
import { attempt, covered, gameColumn, shownZeros } from './training-region.ts';

/** 가운데 열 두 칸의 왼쪽 위 유형 칸(스태미나의 빨강, 지능의 초록). 두 줄의 높이를 이것으로 찾는다 */
const TILE = { x: 0.349, width: 0.042, height: [0.046, 0.058], edge: 0.006, share: 0.7 } as const;
const TILES = [
  { color: [250, 108, 92], tolerance: 45 },
  { color: [20, 195, 140], tolerance: 35 },
] as const;
/** 칸 가운데의 간격, 유형 칸 윗변에서 얼굴 가운데까지, 이웃한 자리의 간격(얼굴 사이의 반) */
const CELL = { pitch: 0.3289, face: 0.096, half: 0.0508 };
/** 훈련 메뉴의 얼굴에 대한 크기. 작아서 크기와 높이를 조금씩 바꿔 여러 번 읽고 모은다 */
const SCALES = [0.62, 0.635, 0.65];
const SHIFTS = [-0.003, -0.0015, 0, 0.0015, 0.003];
/** 얼굴들이 보이는 자리(칸 가운데에서) */
const FACES = { half: 0.152, up: 0.062, down: 0.052 };
/** 건설 Pt의 상승량("+88"): 열 왼쪽에서, 아랫줄의 유형 칸 윗변에서 */
const BUILD = { x: 0.195, width: 0.105, up: 0.1, height: 0.05, digit: 0.025 };

/** 두 줄의 유형 칸 윗변(프레임 px) */
type Rows = readonly [number, number];

async function findRows(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  /** 상승량이 뜨는 줄. 그 아래는 보지 않는다 */
  end: number,
): Promise<Rows | null> {
  const { area, id } = frame.info;
  const { x, width: unit } = gameColumn(area);
  const strip: Rect = {
    x: x + TILE.x * unit,
    y: area.y,
    width: TILE.width * unit,
    height: end - area.y,
  };
  const img = await ctx.analyzer.crop(id, strip, 4096);
  const k = strip.height / img.height;
  const tops = TILES.map(({ color, tolerance }) => {
    /** 그 줄이 유형 칸의 색으로 차 있는지. 흰 그림이 있는 가운데 줄은 아니다 */
    const solid = (y: number) => {
      if (y < 0 || y >= img.height) return false;
      let n = 0;
      for (let i = y * img.width * 4; i < (y + 1) * img.width * 4; i += 4)
        if (colorDistance([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!], color) <= tolerance)
          n++;
      return n >= img.width * TILE.share;
    };
    const px = unit / k;
    const edge = Math.max(2, Math.round(TILE.edge * px));
    const all = (from: number) =>
      Array.from({ length: edge }, (_, i) => solid(from + i)).every(Boolean);
    for (let y = 0; y < img.height; y++) {
      if (solid(y - 1) || !all(y)) continue;
      // 칸의 아래 끝도 같은 색으로 차 있고, 그 바로 아래는 아니다
      let end = y + Math.round(TILE.height[1] * px);
      while (end > y + TILE.height[0] * px && !solid(end)) end--;
      if (end < y + TILE.height[1] * px - 1 && all(end - edge + 1)) return y * k;
    }
    return null;
  });
  const [first, second] = tops;
  if (first == null || second == null || second <= first) return null;
  return [area.y + first, area.y + second];
}

const cellsOf = ({ info: { area } }: AnalyzedFrame, rows: Rows) => {
  const { x, width: unit } = gameColumn(area);
  return rows.flatMap((top) =>
    [-1, 0, 1].map((c) => ({
      x: x + (0.5 + c * CELL.pitch) * unit,
      y: top + CELL.face * unit,
      unit,
    })),
  );
};
type Cell = ReturnType<typeof cellsOf>[number];
const facesRect = ({ x, y, unit }: Cell): Rect => ({
  x: x - FACES.half * unit,
  y: y - FACES.up * unit,
  width: 2 * FACES.half * unit,
  height: (FACES.up + FACES.down) * unit,
});
const buildRect = ({ info: { area } }: AnalyzedFrame, [, second]: Rows): Rect => {
  const { x, width: unit } = gameColumn(area);
  return {
    x: x + BUILD.x * unit,
    y: second - BUILD.up * unit,
    width: BUILD.width * unit,
    height: BUILD.height * unit,
  };
};

/** 가장 많은 값. 없으면 null */
function most<T>(values: readonly (T | null)[]): T | null {
  const count = new Map<T, number>();
  for (const v of values) if (v !== null) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** 한 자리를 여러 번 읽은 것을 모은다. seen = 게이지가 보인 횟수 */
function gather(looks: readonly FaceLook[]) {
  const gauges = looks.flatMap((l) => (l.gauge && l.gauge !== 'absent' ? [l.gauge] : []));
  const bonds = gauges.flatMap((g) => g.bond ?? []).sort((a, b) => a - b);
  const types = looks.map((l) => l.type);
  const kinds = new Set(types.filter((t) => t && t !== 'none'));
  const share = (test: (l: FaceLook) => boolean | null) =>
    looks.filter((l) => test(l)).length / looks.length;
  const face: TrainingPartner = {
    // 하나라도 유형이 보이면 그것이다. 서로 다르게 보이면 모른다
    type: kinds.size === 1 ? [...kinds][0]! : types.every((t) => t === 'none') ? 'none' : null,
    bond: bonds[bonds.length >> 1] ?? null,
    band: most(gauges.map((g) => g.band)),
    hint: share((l) => l.hint) > 0.5 ? true : share((l) => l.hint === false) > 0.5 ? false : null,
    friendship:
      share((l) => l.friendship) > 0.3
        ? true
        : share((l) => l.friendship === false) > 0.7
          ? false
          : null,
  };
  return { seen: looks.filter((l) => l.gauge !== 'absent').length, typed: kinds.size > 0, face };
}

/**
 * 칸 하나의 얼굴들. 얼굴은 칸의 가운데에 모인다: 한 명은 가운데, 두 명은 양옆, 세 명은 가운데와 양 끝이다. 게이지가 흐려 하나를
 * 놓쳐도 나머지의 자리로 몇 명인지 안다. 어느 모양과도 뚜렷이 맞지 않으면 null
 */
async function readCell(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
  cell: Cell,
): Promise<TrainingPartner[] | null> {
  const rect = facesRect(cell);
  if (covered(frame, rect, 0)) return null;
  const patch = new Patch(await ctx.analyzer.crop(frame.info.id, rect, 4096), rect);
  const places = [-2, -1, 0, 1, 2].map((q) =>
    gather(
      SCALES.flatMap((scale) =>
        SHIFTS.map((dy) =>
          faceAt(
            frame,
            patch,
            cell.x + q * CELL.half * cell.unit,
            cell.y + dy * cell.unit,
            scale * cell.unit,
          ),
        ),
      ),
    ),
  );
  const [a, b, c, d, e] = places.map((p) => p.seen) as [number, number, number, number, number];
  const [ends, sides] = [Math.max(a, e), Math.max(b, d)];
  if (Math.max(ends, sides, c) < 3)
    // 게이지는 안 보이는데 유형 표시가 있으면 못 읽은 얼굴이다
    return places.some((p) => p.typed) || Math.max(ends, sides, c) > 0 ? null : [];
  const at =
    sides > 2 * Math.max(ends, c)
      ? [1, 3]
      : ends > 2 * sides
        ? [0, 2, 4]
        : c > 2 * Math.max(sides, ends * 2)
          ? [2]
          : null;
  return at && at.map((i) => places[i]!.face);
}

type SpecialEvent = Extract<RecognitionEvent, { type: 'training-special' }>;
/** 훈련 메뉴의 상승량 읽기: 다섯 스탯과 스킬 Pt의 큰 숫자, 작은 추가분, 큰 숫자가 떴는지 */
type Gains = { main: (number | null)[]; extra: (number | null)[]; shown: boolean[] } | null;

/** 이만큼 읽은 뒤에는 뜸하게 보고, 모두 이만큼 읽으면 그만 읽는다 */
const FAST_READS = 8;
const LATE_MS = 500;
const MAX_READS = 30;
/** 오르지 않는 칸(0)이 있으면 숫자가 덜 나타났거나 앞 훈련의 값이 남은 것일 수 있다: 이만큼 읽고 이어서 같아야 낸다 */
const ZERO_READS = 6;
const ZERO_SAME = 4;

/** [섬 특훈]을 고르고 있는 동안 읽는다 */
export function createSpecialReader() {
  let reads = 0;
  let readAt = 0;
  let same = 0;
  let last = '';
  let sent = '';
  let extra: (number | null)[] = [];
  let buildPt: number | null | undefined;
  let lastBuild: number | null = null;
  let rows: Rows | null = null;
  let faces: TrainingPartner[] | null = null;
  let known: TrainingPartner[] | null = null;
  let rings: Ring[] = [];
  let done = false;

  /** 이어진 두 번이 같아야 정하고, 못 읽은 칸은 앞서 읽은 것을 둔다 */
  const watchFaces = (now: TrainingPartner[] | null, at: number) => {
    if (!now) return;
    const before = faces;
    faces = now;
    // 얼굴의 유형은 흐려서 비는 때가 있다: 수만 같으면 같은 얼굴들이다
    const steady = before?.length === now.length;
    if (!steady) {
      rings = [];
      known = null;
    }
    const lit = now.map((p, i) => watchRing((rings[i] ??= newRing()), p.friendship, at));
    if (!steady) return;
    known = now.map((p, i) => {
      const was = known?.[i];
      const prev = before![i]!;
      const agreed = p.bond !== null && prev.bond !== null && Math.abs(p.bond - prev.bond) <= 2;
      return {
        type: p.type ?? was?.type ?? null,
        bond: agreed ? p.bond : (was?.bond ?? null),
        band: p.band === prev.band && p.band ? p.band : (was?.band ?? null),
        hint: seenMark(was?.hint ?? null, seenMark(prev.hint, p.hint)),
        friendship: lit[i]!,
      };
    });
  };

  return {
    reset() {
      reads = same = 0;
      last = sent = '';
      extra = [];
      buildPt = undefined;
      lastBuild = null;
      rows = faces = known = null;
      rings = [];
      done = false;
    },
    /** 이 화면에서 읽는 자리(시설 칸의 얼굴, 건설 Pt) */
    areas: (frame: AnalyzedFrame): Rect[] =>
      rows ? [...cellsOf(frame, rows).map(facesRect), buildRect(frame, rows)] : [],
    async read(
      frame: AnalyzedFrame,
      ctx: RecognizerContext,
      key: string,
      /** 상승량이 뜨는 줄의 윗변 */
      end: number,
      gains: () => Promise<Gains>,
    ): Promise<SpecialEvent[]> {
      if (done || reads >= MAX_READS) return [];
      if (reads >= FAST_READS && frame.at - readAt < LATE_MS) return [];
      const cells = await gains();
      // 모두 덮였으면 세지 않는다: 창을 치우면 읽는다
      if (!cells || cells.main.every((v) => v === null)) return [];
      reads++;
      readAt = frame.at;
      extra = cells.extra.map((v, i) => v ?? extra[i] ?? null);
      const total = cells.main.map((v, i) => (v === null ? null : v + (extra[i] ?? 0)));
      const text = JSON.stringify([total, shownZeros(total, cells.shown)]);
      same = text === last ? same + 1 : 1;
      last = text;
      // 상승량이 먼저다: 시설 칸에서 난 오류로 잃지 않는다
      await attempt(ctx, 'special cells', async () => {
        rows ??= await findRows(frame, ctx, end);
        if (!rows) return;
        const rect = buildRect(frame, rows);
        if (!covered(frame, rect, 0)) {
          const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
          const found = readGains(img, BUILD.digit * gameColumn(frame.info.area).width);
          const now = found.length === 1 ? found[0]!.value : null;
          if (now !== null && now === lastBuild) buildPt = now;
          lastBuild = now;
        }
        buildPt ??= null;
        const all: TrainingPartner[] = [];
        for (const cell of cellsOf(frame, rows)) {
          const got = await readCell(frame, ctx, cell);
          if (!got) return watchFaces(null, frame.at);
          all.push(...got);
        }
        watchFaces(all, frame.at);
      });
      // 상한에 닿은 스탯의 `+0`은 읽은 값이라 기다리지 않는다(D496)
      const absent = total.some((v, i) => v === 0 && !cells.shown[i]);
      const settled = absent ? reads >= ZERO_READS && same >= ZERO_SAME : same >= 2;
      if (!settled) return [];
      const e: SpecialEvent = {
        type: 'training-special',
        at: frame.at,
        key,
        gains: total.slice(0, 5),
        skillPt: total[5]!,
        ...(buildPt !== undefined && { buildPt }),
        ...(known && { partners: known }),
      };
      done =
        ![...total, ...extra, buildPt ?? null].includes(null) &&
        !!known &&
        !known.some((p) => Object.values(p).includes(null));
      const now = JSON.stringify({ ...e, at: 0 });
      if (now === sent) return [];
      sent = now;
      const n = (v: number | string | boolean | null | undefined) =>
        v === null || v === undefined ? 'n' : typeof v === 'boolean' ? +v : v;
      ctx.debug?.(
        `UmaCapture special key=${key} gains=${e.gains.map(n).join(',')} pt=${n(e.skillPt)} build=${n(e.buildPt)} faces=${known?.length ?? 'n'}${known?.length ? ` [${known.map((p) => `${n(p.type)}/${n(p.band)}/${n(p.bond)}/${n(p.friendship)}`).join(' ')}]` : ''} reads=${reads}`,
      );
      return [e];
    },
  };
}
