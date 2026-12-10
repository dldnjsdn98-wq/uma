/**
 * 합성 녹화 영상 만들기(E2E·수동 확인용): 합성 보유 목록 스크롤 프레임을 webm(VP8)으로 묶는다.
 *
 *   pnpm --filter @uma/tool-capture-check exec tsx src/make-video.ts [출력.webm] [폭]
 *
 * ffmpeg가 필요하다. 결과는 fixtures/capture/synthetic-owned-cards.webm(기본, 720×1280)으로 저장소에 들어 있다.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { captureScenarios } from '../../../fixtures/capture/screens.mjs';
import { ROOT } from './harness.ts';

const out = path.resolve(
  process.argv[2] ?? path.join(ROOT, 'fixtures/capture/synthetic-owned-cards.webm'),
);
const width = Number(process.argv[3] ?? 720);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-video-'));
try {
  const [owned] = await captureScenarios(sharp, { jpeg: 0 });
  let i = 0;
  for (const make of owned!.frames) {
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
    '1.5',
    '-i',
    path.join(dir, '%04d.png'),
    '-c:v',
    'libvpx',
    '-b:v',
    '0',
    '-crf',
    '12',
    '-deadline',
    'good',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '6',
    out,
  ]);
  process.stdout.write(`${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${i}장)\n`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
