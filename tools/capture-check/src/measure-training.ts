/**
 * 육성 도우미(T15) 인식 정확도표(완료 기준 1). 합성 육성 녹화 기준이다(실제 게임 화면 아님).
 *
 *   pnpm --filter @uma/tool-capture-check measure:training [-- --quick]
 */
import sharp from 'sharp';
import { trainingScenario } from '../../../fixtures/capture/training-screens.mjs';
import { hasKoreanFont, nodeOcr, pct } from './harness.ts';
import { runTraining, scoreTraining } from './training.ts';

/** 변형: 기본 PC 창(1080×1920, JPEG 82) 두 판 + 작은 창·낮은 화질 한 판 */
const VARIANTS = [
  { label: '1080×1920 seed 3', seed: 3 },
  { label: '1080×1920 seed 5', seed: 5 },
  { label: '720×1280 JPEG 60 seed 7', seed: 7, width: 720, height: 1280, jpeg: 60 },
];
const variants = process.argv.includes('--quick') ? VARIANTS.slice(0, 1) : VARIANTS;
if (!hasKoreanFont) {
  process.stdout.write('한글 글꼴이 없어 OCR을 측정할 수 없습니다(fc-list :lang=ko)\n');
  process.exit(0);
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const ocr = nodeOcr();
const cols: {
  label: string;
  rows: Record<string, [number, number]>;
  wrong: Record<string, number>;
  ms: number[];
}[] = [];
for (const { label, ...o } of variants) {
  const s = await trainingScenario(sharp, o);
  const run = await runTraining(s.frames, s.truth.deck, ocr);
  const sc = scoreTraining(run, s.truth, s.frameKinds);
  cols.push({ label, ...sc, ms: run.ms });
  process.stderr.write(`· 합성 육성 ${label} 완료 (${s.frames.length}프레임)\n`);
}
await ocr.dispose();
const keys = Object.keys(cols[0]!.rows);
const head = `| 항목 | ${cols.map((c) => `합성 ${c.label}`).join(' | ')} | 합계 |\n|---|${cols.map(() => '---|').join('')}---|`;
const lines = keys.map((k) => {
  const sum = cols.reduce<[number, number]>(
    (a, c) => [a[0] + c.rows[k]![0], a[1] + c.rows[k]![1]],
    [0, 0],
  );
  return `| ${k} | ${cols.map((c) => pct(c.rows[k]!)).join(' | ')} | ${pct(sum)} |`;
});
const wrongKeys = Object.keys(cols[0]!.wrong);
const wrongLine = `| 오인식(정답에 없음) | ${cols.map((c) => wrongKeys.map((k) => `${k} ${c.wrong[k]}`).join('<br>')).join(' | ')} | |`;
const msLine = `| 프레임당 ms(중앙/최대) | ${cols.map((c) => `${Math.round(median(c.ms))} / ${Math.round(Math.max(...c.ms))}`).join(' | ')} | |`;
process.stdout.write(
  `\n측정: ${new Date().toISOString().slice(0, 10)} · 합성 기준 · Node(tesseract.js kor, LSH ORB)\n\n${[head, ...lines, wrongLine, msLine].join('\n')}\n`,
);
