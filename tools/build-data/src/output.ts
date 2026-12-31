/** 산출물을 디스크에 쓰고 비교한다 */
import fs from 'node:fs';
import path from 'node:path';
import type { OutFile } from './emit/context';
import { GENERATED } from './paths';
import { writeFile } from './util';

/** 출력 폴더를 산출물로 맞춘다(생성 목록에 없는 파일은 지운다). */
export function writeAll(files: OutFile[], root = GENERATED): { written: number; removed: number } {
  const want = new Set(files.map((f) => f.path));
  let removed = 0;
  for (const rel of listFiles(root)) {
    if (!want.has(rel)) {
      fs.rmSync(path.join(root, rel));
      removed++;
    }
  }
  let written = 0;
  for (const f of files) {
    const abs = path.join(root, f.path);
    if (fs.existsSync(abs) && fs.readFileSync(abs, 'utf8') === f.content) continue;
    writeFile(abs, f.content);
    written++;
  }
  return { written, removed };
}

/** root 아래 모든 파일의 상대 경로('/' 구분) */
function listFiles(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const walk = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  return walk(root).map((abs) => path.relative(root, abs).split(path.sep).join('/'));
}

/** 디스크의 산출물이 지금 빌드 결과와 같은지(결정적 출력·커밋 누락·남은 옛 파일 확인). */
export function diffAll(files: OutFile[], root = GENERATED): string[] {
  const diffs: string[] = [];
  const want = new Set(files.map((f) => f.path));
  for (const rel of listFiles(root)) if (!want.has(rel)) diffs.push(`남은 파일: ${rel}`);
  for (const f of files) {
    const abs = path.join(root, f.path);
    if (!fs.existsSync(abs)) diffs.push(`없음: ${f.path}`);
    else if (fs.readFileSync(abs, 'utf8') !== f.content) diffs.push(`다름: ${f.path}`);
  }
  return diffs;
}
