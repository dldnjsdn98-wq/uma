/** 측정 결과 읽기(compare.mjs·timing.mjs 공용) */
import fs from 'node:fs';

export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** Playwright JSON 리포트의 테스트 목록 */
export function e2eTests(file) {
  const out = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests)
        out.push({
          key: `${t.projectName} › ${spec.file} › ${spec.title}`,
          status: t.status,
          annotations: t.results.at(-1)?.annotations ?? t.annotations ?? [],
        });
    for (const s of suite.suites ?? []) walk(s);
  };
  for (const s of readJson(file).suites) walk(s);
  return out;
}
