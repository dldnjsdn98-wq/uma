/**
 * '우마무스메 상세' 화면 위쪽의 자리(RUN-01). 스탯 표의 초록 머리 띠를 기준점으로 삼아 칸을 찾는다.
 * 접은 화면(1080×2520)과 펼친 화면(1080×1200) 실제 캡처에서 이 비율이 같았다. 순수 함수다.
 */
import type { AptitudeKey } from '@uma/domain/grades';
import type { StatKeyName } from '@uma/schema/goal';
import { binarizeForOcr, cropRgba, readDigits, type Rect, type RgbaImage } from '@uma/vision';
import { readGrade } from './letter.ts';
import { MAX_STAT } from '../store.ts';

/** 스탯 표의 자리. 모든 위치는 스탯 칸 폭(unit)의 배수로 잰다 */
export interface HeaderFrame {
  /** 스탯 칸 하나의 폭(px) */
  unit: number;
  /** 첫 스탯 칸의 왼쪽 x */
  left: number;
  /** 초록 띠의 가운데 y */
  top: number;
  /** 띠가 그림의 왼쪽이나 오른쪽 끝에 붙어 있음: 표가 잘려 칸 폭과 자리가 틀릴 수 있다. 값은 읽지 않는다 */
  cut: boolean;
}

/** 스탯 표 머리의 초록 띠: 칸 다섯 개 폭, 높이는 칸 폭의 0.2배쯤 */
const COLUMNS: readonly StatKeyName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const BAND_RATIO = { min: 15, max: 40 };
/** 화면 폭의 이만큼은 되어야 띠로 본다. 띠 안의 글자와 칸 구분선은 끊긴 것으로 치지 않는다 */
const MIN_RUN = 0.2;
const MAX_GAP = 0.04;
/** 띠와 그림 끝 사이가 칸 폭의 이만큼도 안 되면 잘린 것으로 본다. 띠 끝이 아이콘이나 글자에 걸려 조금 떨어져 보인다 */
const EDGE = 0.1;
/** 다섯 칸 가운데 이만큼은 숫자가 읽혀야 스탯 표다(인자·스킬 제목 띠와 가른다) */
const MIN_STATS = 4;
/** 아무 스탯도 읽지 않음 */
export const NO_STATS: Record<StatKeyName, number | null> = {
  speed: null,
  stamina: null,
  power: null,
  guts: null,
  wit: null,
};

function isGreen(r: number, g: number, b: number): boolean {
  return g > 130 && g - b > 90 && g - r > 40;
}

interface Run {
  from: number;
  to: number;
}

/** 한 줄에서 가장 긴 초록 구간 */
function greenRun({ width, data }: RgbaImage, y: number): Run | null {
  const gap = width * MAX_GAP;
  let best: Run | null = null;
  let run: Run | null = null;
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (!isGreen(data[i]!, data[i + 1]!, data[i + 2]!)) continue;
    if (run && x - run.to <= gap) run.to = x;
    else run = { from: x, to: x };
    if (!best || run.to - run.from > best.to - best.from) best = { ...run };
  }
  return best && best.to - best.from >= width * MIN_RUN ? best : null;
}

/** 가로로 긴 초록 띠를 위에서부터 찾는다 */
function greenBands(img: RgbaImage): HeaderFrame[] {
  const out: HeaderFrame[] = [];
  let band: { top: number; bottom: number; runs: Run[] } | null = null;
  const close = () => {
    if (!band) return;
    const { top, bottom, runs } = band;
    band = null;
    // 가운데 값이라 띠 끝의 번짐이나 한두 줄의 끊김에 흔들리지 않는다
    const mid = (f: (r: Run) => number) => runs.map(f).sort((a, b) => a - b)[runs.length >> 1]!;
    const left = mid((r) => r.from);
    const width = mid((r) => r.to) - left + 1;
    const ratio = width / (bottom - top + 1);
    if (ratio < BAND_RATIO.min || ratio > BAND_RATIO.max) return;
    const unit = width / COLUMNS.length;
    const cut = Math.min(left, img.width - left - width) < unit * EDGE;
    out.push({ unit, left, top: (top + bottom) / 2, cut });
  };
  for (let y = 0; y < img.height; y++) {
    const run = greenRun(img, y);
    const last = band?.runs.at(-1);
    const slack = img.width * 0.01;
    const same =
      run && last && Math.abs(run.from - last.from) <= slack && Math.abs(run.to - last.to) <= slack;
    if (band && same) {
      band.runs.push(run);
      band.bottom = y;
    } else {
      close();
      if (run) band = { top: y, bottom: y, runs: [run] };
    }
  }
  close();
  return out;
}

/** 스탯 숫자를 읽는다. 숫자 모양이 확실하지 않거나 범위를 벗어난 칸은 null */
function readStats(img: RgbaImage, frame: HeaderFrame): Record<StatKeyName, number | null> {
  const read = (i: number) => {
    const cell = cropInside(img, at(frame, i + 0.42, 0.19, 0.55, 0.21));
    if (!cell) return null;
    const { text, sure } = readDigits(binarizeForOcr(cell));
    const n = Number(text);
    return sure && n >= 1 && n <= MAX_STAT ? n : null;
  };
  return Object.fromEntries(COLUMNS.map((k, i) => [k, read(i)])) as Record<
    StatKeyName,
    number | null
  >;
}

/** 스탯 표를 찾는다. 띠 아래 칸에서 숫자가 읽히는 것만 스탯 표다 */
export function findHeader(
  img: RgbaImage,
): { frame: HeaderFrame; stats: Record<StatKeyName, number | null> } | null {
  for (const frame of greenBands(img)) {
    const stats = readStats(img, frame);
    if (Object.values(stats).filter((v) => v != null).length >= MIN_STATS)
      return { frame, stats: frame.cut ? NO_STATS : stats };
  }
  return null;
}

/** 칸 폭의 배수로 적은 자리 → px */
const at = (f: HeaderFrame, x: number, y: number, w: number, h: number): Rect => ({
  x: Math.round(f.left + f.unit * x),
  y: Math.round(f.top + f.unit * y),
  width: Math.round(f.unit * w),
  height: Math.round(f.unit * h),
});

/** 자리가 그림 안에 다 들어올 때만 자른다. 잘린 글자는 다른 글자로 읽힌다(1796의 아래가 잘리면 176) */
const cropInside = (img: RgbaImage, r: Rect): RgbaImage | null =>
  r.x < 0 || r.y < 0 || r.x + r.width > img.width || r.y + r.height > img.height
    ? null
    : cropRgba(img, r);

const APTITUDE_ROWS: readonly { y: number; keys: readonly AptitudeKey[] }[] = [
  { y: 0.735, keys: ['turf', 'dirt'] },
  { y: 1.033, keys: ['short', 'mile', 'middle', 'long'] },
  { y: 1.33, keys: ['runner', 'leader', 'betweener', 'chaser'] },
];

/** 적성 글자를 읽는다. 읽지 못한 칸은 넣지 않는다 */
export function readAptitudes(
  img: RgbaImage,
  frame: HeaderFrame,
): Partial<Record<AptitudeKey, number>> {
  if (frame.cut) return {};
  const cells = APTITUDE_ROWS.flatMap(({ y, keys }) =>
    keys.map((key, i) => ({ key, rect: at(frame, 1.62 + 0.985 * i, y - 0.095, 0.2, 0.19) })),
  );
  return Object.fromEntries(
    cells.flatMap(({ key, rect }) => {
      const cell = cropInside(img, rect);
      const grade = cell && readGrade(cell);
      return grade == null ? [] : [[key, grade]];
    }),
  );
}

/** 초상 오른쪽의 칭호 줄과 이름 줄. 사진이 그 위에서 잘렸으면 null */
export function namePlate(
  img: RgbaImage,
  f: HeaderFrame,
): { title: RgbaImage; name: RgbaImage } | null {
  if (f.cut) return null;
  const title = cropInside(img, at(f, 2.3, -1.54, 2.25, 0.23));
  const name = cropInside(img, at(f, 2.3, -1.31, 2.25, 0.24));
  return title && name ? { title, name } : null;
}

/** [스킬] 탭을 고른 화면인지. 고른 탭은 초록이다(글자가 없는 왼쪽 부분을 본다) */
export function isSkillTab(img: RgbaImage, f: HeaderFrame): boolean {
  const tab = cropInside(img, at(f, 0.2, 1.66, 0.3, 0.12));
  if (!tab) return false;
  const { width, height, data } = tab;
  let green = 0;
  for (let i = 0; i < width * height; i++)
    if (isGreen(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)) green++;
  return green > (width * height) / 2;
}

/** 탭 아래의 스킬 목록 부분(그림 끝까지) */
export function listRect(img: RgbaImage, f: HeaderFrame): Rect {
  const x = Math.max(0, Math.round(f.left - f.unit * 0.1));
  const y = Math.min(img.height - 1, Math.round(f.top + f.unit * 1.95));
  return {
    x,
    y,
    width: Math.min(img.width - x, Math.round(f.unit * 5.2)),
    height: img.height - y,
  };
}
