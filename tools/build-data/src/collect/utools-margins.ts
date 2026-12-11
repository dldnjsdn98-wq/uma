/**
 * GOAL-03 실측 마신차: u-tools(ウマ娘.攻略.tools) 코스별 스킬 효과 페이지 → sources/utools-margins/
 *
 *   pnpm --filter @uma/build-data collect -- utools-margins [--refresh] [--out <폴더>]
 *
 * - 대상: packages/data/generated/courses/index.json의 코스. 각질 4종 페이지를 차례로 받는다.
 * - 요청 간격 2초 이상, 동시 요청 1개, 일반 User-Agent. 원본 HTML은 저장하지 않고 추출한 행만 쓴다.
 * - 코스 하나를 다 받으면 바로 파일을 쓰므로, 중단 후 다시 실행하면 받은 코스·건너뛴 코스는 넘어간다(--refresh는 처음부터).
 * - 페이지 없음(404)·코스 불일치·구조 다름은 건너뛰고 _status.json에 이유를 남긴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { GENERATED, SOURCES } from '../paths';
import { readJson, stringify, writeFile } from '../util';
import { politeText } from './http';
import {
  UTOOLS_BASE,
  UTOOLS_STYLES,
  effectsUrl,
  parseEffectsPage,
  type UtoolsCourse,
  type UtoolsRow,
} from './utools-parse';

export const UTOOLS_MARGINS_DIR = path.join(SOURCES, 'utools-margins');
const INTERVAL_MS = 2000;

/** sources/utools-margins/{courseKey}.json */
export interface UtoolsMarginsSource {
  source: string;
  courseKey: string;
  checkedAt: string;
  course: UtoolsCourse;
  styles: { style: string; url: string; baseline: number[][]; rows: UtoolsRow[] }[];
}

export interface UtoolsSkip {
  courseKey: string;
  reason: 'not-found' | 'mismatch' | 'parse';
  detail: string;
  checkedAt: string;
}

/** sources/utools-margins/_status.json */
export interface UtoolsStatus {
  source: string;
  skipped: UtoolsSkip[];
}

interface OurCourse {
  courseKey: string;
  trackId: string;
  length: number;
  terrain: number;
}

export function courseMismatch(ours: OurCourse, page: UtoolsCourse): string | null {
  const diff: string[] = [];
  if (String(page.id) !== ours.courseKey) diff.push(`id ${page.id}≠${ours.courseKey}`);
  if (page.distance !== ours.length) diff.push(`거리 ${page.distance}≠${ours.length}`);
  if (String(page.raceTrackId) !== ours.trackId)
    diff.push(`경기장 ${page.raceTrackId}≠${ours.trackId}`);
  if (page.ground !== ours.terrain) diff.push(`마장 ${page.ground}≠${ours.terrain}`);
  return diff.length ? diff.join(', ') : null;
}

export async function collectUtoolsMargins(opts: {
  out?: string;
  refresh?: boolean;
}): Promise<void> {
  const dir = opts.out ?? UTOOLS_MARGINS_DIR;
  const statusFile = path.join(dir, '_status.json');
  const status: UtoolsStatus =
    !opts.refresh && fs.existsSync(statusFile)
      ? readJson(statusFile)
      : { source: UTOOLS_BASE, skipped: [] };
  const done = new Set(status.skipped.map((s) => s.courseKey));
  const saveStatus = () => {
    status.skipped.sort((a, b) => Number(a.courseKey) - Number(b.courseKey));
    writeFile(statusFile, stringify(status, true));
  };
  const skip = (s: Omit<UtoolsSkip, 'checkedAt'>) => {
    status.skipped = status.skipped.filter((x) => x.courseKey !== s.courseKey);
    status.skipped.push({ ...s, checkedAt: todayKst() });
    saveStatus();
    console.log(`  건너뜀 ${s.courseKey}: ${s.reason} ${s.detail}`);
  };

  const index = readJson<{ items: OurCourse[] }>(path.join(GENERATED, 'courses/index.json'));
  let fetched = 0;
  for (const c of index.items) {
    const file = path.join(dir, `${c.courseKey}.json`);
    if (!opts.refresh && (done.has(c.courseKey) || fs.existsSync(file))) continue;
    const styles: UtoolsMarginsSource['styles'] = [];
    let page: UtoolsCourse | null = null;
    let failed = false;
    for (const [style, slug] of UTOOLS_STYLES) {
      const url = effectsUrl(c.courseKey, slug);
      const res = await politeText(url, INTERVAL_MS);
      if (res.status === 404) {
        // 효과 페이지가 없는 코스: 첫 각질에서 404면 코스 전체를 건너뛴다
        skip({ courseKey: c.courseKey, reason: 'not-found', detail: `${slug} 404` });
        failed = true;
        break;
      }
      const parsed = parseEffectsPage(res.text, slug);
      if (!parsed) {
        skip({ courseKey: c.courseKey, reason: 'parse', detail: `${slug} 루트 없음` });
        failed = true;
        break;
      }
      const diff = courseMismatch(c, parsed.course);
      if (diff) {
        skip({ courseKey: c.courseKey, reason: 'mismatch', detail: diff });
        failed = true;
        break;
      }
      page = parsed.course;
      styles.push({ style, url, baseline: parsed.baseline, rows: parsed.rows });
    }
    fetched++;
    if (failed || !page) continue;
    const src: UtoolsMarginsSource = {
      source: UTOOLS_BASE,
      courseKey: c.courseKey,
      checkedAt: todayKst(),
      course: page,
      styles,
    };
    writeFile(file, stringify(src));
    status.skipped = status.skipped.filter((x) => x.courseKey !== c.courseKey);
    saveStatus();
    console.log(`  ${c.courseKey}: ${styles.map((s) => s.rows.length).join('/')}행`);
  }
  saveStatus();
  console.log(
    `utools-margins: 이번 실행 ${fetched}코스 요청, 건너뜀 누계 ${status.skipped.length}`,
  );
}
