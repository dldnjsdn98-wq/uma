/** 빌드 결과의 JS·CSS 크기: node bundle.mjs <작업 폴더> → "<폴더> <확장자> files= raw= gzip=" */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const tree = process.argv[2];
for (const dir of ['apps/web/dist', 'apps/desktop/out', 'apps/extension/dist']) {
  const files = fs
    .readdirSync(path.join(tree, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath, f.name));
  for (const ext of ['.js', '.css']) {
    const bodies = files.filter((f) => f.endsWith(ext)).map((f) => fs.readFileSync(f));
    const sum = (size) => bodies.reduce((n, b) => n + size(b), 0);
    process.stdout.write(
      `${dir} ${ext} files=${bodies.length} raw=${sum((b) => b.length)} gzip=${sum((b) => gzipSync(b).length)}\n`,
    );
  }
}
