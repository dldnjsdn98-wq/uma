/** 서포트 카드 그림은 3:4다. 비율을 주지 않으면 ImageCard가 정사각형으로 자른다(docs/05 5.3) */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const FEATURES = join(import.meta.dirname, '../..');
// 기능마다 src만 읽는다. 기능 폴더째 재귀로 읽으면 pnpm의 node_modules 연결을 따라 끝없이 들어간다
const files = readdirSync(FEATURES).flatMap((feature) => {
  const src = join(FEATURES, feature, 'src');
  return existsSync(src)
    ? readdirSync(src, { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
        .map((f) => join(feature, 'src', f))
    : [];
});

it('서포트 그림을 쓰는 ImageCard에는 모두 3:4 비율이 있다', () => {
  let used = 0;
  const cropped: string[] = [];
  for (const file of files) {
    // <ImageCard 하나의 속성은 다음 JSX 태그가 시작되기 전까지의 글에 있다(overlay는 그 뒤에 온다)
    for (const [i, part] of readFileSync(join(FEATURES, file), 'utf8')
      .split('<ImageCard')
      .slice(1)
      .entries()) {
      const props = part.split(/<[A-Za-z]|\n\s*\/>/)[0]!;
      if (!props.includes("assetUrl('supports'")) continue;
      used++;
      if (!props.includes('ratio={0.75}')) cropped.push(`${file} ${i + 1}번째`);
    }
  }
  expect(used).toBeGreaterThan(10);
  expect(cropped).toEqual([]);
});
