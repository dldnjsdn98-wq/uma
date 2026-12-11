/**
 * 화면 종류별 인식 정확도 측정표(T04 완료 기준 1).
 *
 *   pnpm --filter @uma/tool-capture-check measure            # 합성 녹화 3종 + 실제 녹화(있으면)
 *   pnpm --filter @uma/tool-capture-check measure -- --quick # 합성 9:16만
 *   pnpm --filter @uma/tool-capture-check measure -- --only=letterbox
 *
 * 결과는 마크다운 표로 출력한다. 합성 녹화는 실제 게임 화면이 아니므로 "합성 기준"으로 읽는다.
 */
import sharp from 'sharp';
import {
  captureScenarios,
  factorDictionary,
  type CaptureScenario,
} from '../../../fixtures/capture/screens.mjs';
import { loadScreenProfiles } from '@uma/capture';
import {
  finalCandidates,
  finalFactors,
  hasKoreanFont,
  loadRecordings,
  nodeOcr,
  pct,
  runFrames,
  scoreFactors,
  scoreKinds,
  scoreOwnership,
  type Score,
} from './harness.ts';

const quick = process.argv.includes('--quick');
/** --only=9x16|phone|letterbox: 그 묶음만 */
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const want = (k: string) => (only ? only === k : k === '9x16' || !quick);

interface Row {
  set: string;
  scenario: string;
  kinds: [number, number];
  score: Score | null;
  frames: number;
  msMedian: number;
  msMax: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

async function measureSet(
  set: string,
  scenarios: CaptureScenario[],
  dict: string[],
): Promise<Row[]> {
  const ocr = hasKoreanFont || set.startsWith('실제') ? nodeOcr() : null;
  const rows: Row[] = [];
  for (const s of scenarios) {
    // 실제 녹화는 앱 기본 프로필(실기기 보정값), 합성 녹화는 합성 화면 전용 프로필
    const r = await runFrames(s.frames, {
      ocr,
      factorNames: dict,
      ...(set.startsWith('실제') ? { profiles: loadScreenProfiles() } : {}),
    });
    let score: Score | null = null;
    if (s.truth.cards)
      score = scoreOwnership('보유 말', finalCandidates(r.events, 'cards'), s.truth.cards);
    else if (s.truth.supports)
      score = scoreOwnership('서포트', finalCandidates(r.events, 'supports'), s.truth.supports);
    else if (s.truth.factors && ocr)
      score = scoreFactors('인자', finalFactors(r.events), s.truth.factors);
    rows.push({
      set,
      scenario: s.name,
      kinds: scoreKinds(r.kinds, s.frameKinds ?? s.kind),
      score,
      frames: r.processed,
      msMedian: Math.round(median(r.ms)),
      msMax: Math.round(Math.max(0, ...r.ms)),
    });
    process.stderr.write(`· ${set} ${s.name} 완료\n`);
  }
  await ocr?.dispose();
  return rows;
}

function table(rows: Row[]): string {
  const head =
    '| 녹화 | 화면 | 판별 | 찾음(재현율) | 오인식 | 중복 | 보조 지표 | 처리 프레임 | 프레임당 ms(중앙/최대) |\n|---|---|---|---|---|---|---|---|---|';
  const lines = rows.map((r) => {
    const s = r.score;
    const extra = s
      ? Object.entries(s.extra)
          .map(([k, v]) => `${k} ${pct(v)}`)
          .join('<br>')
      : '';
    return `| ${r.set} | ${r.scenario} | ${pct(r.kinds)} | ${s ? pct([s.found, s.truth]) : '—'} | ${s ? `${s.wrong}/${s.predicted}` : '—'} | ${s ? s.duplicates : '—'} | ${extra} | ${r.frames} | ${r.msMedian} / ${r.msMax} |`;
  });
  return [head, ...lines].join('\n');
}

const dict = factorDictionary();
const rows: Row[] = [];
if (want('9x16'))
  rows.push(...(await measureSet('합성 9:16', await captureScenarios(sharp), dict)));
if (want('phone'))
  rows.push(
    ...(await measureSet(
      '합성 폰 1080×2340',
      await captureScenarios(sharp, { height: 2340 }),
      dict,
    )),
  );
if (want('letterbox'))
  rows.push(
    ...(await measureSet(
      '합성 가로 창(레터박스)',
      await captureScenarios(sharp, { letterbox: { width: 1920, height: 1080 } }),
      dict,
    )),
  );
const real = loadRecordings();
if (real.length) rows.push(...(await measureSet('실제 녹화', real, dict)));

process.stdout.write(
  `\n측정: ${new Date().toISOString().slice(0, 10)} · 한글 글꼴 ${hasKoreanFont ? '있음(인자 OCR 측정)' : '없음(인자 생략)'}\n\n`,
);
process.stdout.write(`${table(rows)}\n`);
if (!real.length)
  process.stdout.write('\n실제 녹화 없음: fixtures/capture/recordings/README.md 참고\n');
