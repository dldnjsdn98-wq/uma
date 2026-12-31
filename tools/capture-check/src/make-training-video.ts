/**
 * 합성 육성 녹화 영상(E2E·수동 확인용): 합성 육성 프레임열(시작 화면 → HUD·이벤트·힌트 → 스킬 화면)을 webm으로 묶는다.
 *
 *   pnpm --filter @uma/tool-capture-check exec tsx src/make-training-video.ts [출력.webm] [폭]
 *
 * ffmpeg가 필요하다. 결과는 fixtures/capture/synthetic-training.webm(기본 720×1280, 프레임당 1초). 합성 기준이다.
 * 앱 프로필은 HUD·이벤트가 실기기 배치라, 앱에 넣으면 시작·힌트·스킬 화면만 인식된다(T15 결정 기록 D6).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { trainingScenario } from '../../../fixtures/capture/training-screens.mjs';
import { ROOT } from './harness.ts';

const out = path.resolve(
  process.argv[2] ?? path.join(ROOT, 'fixtures/capture/synthetic-training.webm'),
);
const width = Number(process.argv[3] ?? 720);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-training-video-'));
try {
  const s = await trainingScenario(sharp, { jpeg: 0, seed: 3 });
  let i = 0;
  for (const make of s.frames) {
    const f = await make();
    await sharp(Buffer.from(f.data.buffer, f.data.byteOffset, f.data.length), {
      raw: { width: f.width, height: f.height, channels: 4 },
    })
      .resize(width)
      .png()
      .toFile(path.join(dir, `${String(i++).padStart(4, '0')}.png`));
  }
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    '1',
    '-i',
    path.join(dir, '%04d.png'),
    '-c:v',
    'libvpx',
    '-b:v',
    '0',
    '-crf',
    '10',
    '-deadline',
    'good',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '4',
    out,
  ]);
  process.stdout.write(`${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${i}장)\n`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
