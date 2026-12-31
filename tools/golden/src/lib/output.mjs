import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './legacy.mjs';

const OUT = path.join(REPO, 'fixtures/golden');

/** [파일 이름, 내용] 목록을 fixtures/golden에 쓴다. check면 쓰지 않고 커밋본과 다른 파일 이름을 돌려준다 */
export function writeOrCompare(texts, check) {
  const differs = [];
  fs.mkdirSync(OUT, { recursive: true });
  for (const [file, text] of texts) {
    const abs = path.join(OUT, file);
    if (!check) fs.writeFileSync(abs, text);
    else if (!fs.existsSync(abs) || fs.readFileSync(abs, 'utf8') !== text) differs.push(file);
  }
  return differs;
}
