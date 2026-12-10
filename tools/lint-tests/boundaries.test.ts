/**
 * 의존 규칙 실패 예시 테스트(T00 완료 기준 3).
 * fixtures/ 아래 가짜 패키지 구조에 일부러 규칙을 어긴 파일을 두고, 검사가 잡아내는지 확인한다.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

interface Violation {
  from: string;
  to: string;
  rule: { name: string };
}

let violations: Violation[] = [];

beforeAll(() => {
  const r = spawnSync(
    process.execPath,
    [
      join(root, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs'),
      'tools/lint-tests/fixtures',
      '--config',
      '.dependency-cruiser.cjs',
      '--output-type',
      'json',
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  const out = JSON.parse(r.stdout) as { summary: { violations: Violation[] } };
  violations = out.summary.violations;
}, 60_000);

const hit = (fromEnd: string, rule: string) =>
  violations.some((v) => v.from.endsWith(fromEnd) && v.rule.name === rule);
const anyFrom = (fromEnd: string) => violations.some((v) => v.from.endsWith(fromEnd));

describe('dependency-cruiser 경계 규칙', () => {
  it('기능 → 다른 기능 내부 import를 잡는다', () => {
    expect(hit('alpha/src/bad-feature-import.ts', 'no-feature-to-feature')).toBe(true);
  });
  it('기능 → 다른 기능 패키지(이름 import)를 잡는다', () => {
    expect(hit('alpha/src/bad-workspace-import.ts', 'no-feature-to-feature')).toBe(true);
  });
  it('다른 기능의 selectors.ts는 허용한다', () => {
    expect(anyFrom('alpha/src/ok-selectors.ts')).toBe(false);
  });
  it('domain → ui를 잡는다', () => {
    expect(hit('domain/src/bad-ui.ts', 'domain-pure')).toBe(true);
  });
  it('domain → preact를 잡는다', () => {
    expect(hit('domain/src/bad-preact.ts', 'domain-pure')).toBe(true);
  });
  it('domain → core는 허용한다', () => {
    expect(anyFrom('domain/src/ok.ts')).toBe(false);
  });
});

describe('ESLint: domain의 DOM·브라우저 API 사용', () => {
  const eslint = new ESLint({ cwd: root });
  const lint = async (code: string, filePath: string) => {
    const [res] = await eslint.lintText(code, { filePath: join(root, filePath) });
    return res!.messages.filter(
      (m) => m.ruleId === 'no-restricted-globals' || m.ruleId === 'no-restricted-syntax',
    );
  };

  it('document·localStorage·fetch 사용을 잡는다', async () => {
    const msgs = await lint(
      [
        'export const a = () => document.title;',
        "export const b = () => localStorage.getItem('x');",
        "export const c = () => fetch('/x');",
        'export const d = () => globalThis.window;',
      ].join('\n'),
      'packages/domain/src/__lint_example__.ts',
    );
    expect(msgs).toHaveLength(4);
  });

  it('순수 함수는 통과', async () => {
    expect(
      await lint(
        'export const add = (a: number, b: number) => a + b;',
        'packages/domain/src/__ok__.ts',
      ),
    ).toHaveLength(0);
  });

  it('domain 밖에서는 DOM을 쓸 수 있다', async () => {
    expect(
      await lint('export const t = () => document.title;', 'packages/ui/src/__ok__.ts'),
    ).toHaveLength(0);
  });
});

describe('ESLint: 기능 간 import는 selectors만', () => {
  const eslint = new ESLint({ cwd: root });
  const lint = async (code: string, filePath: string, rule: string) => {
    const [res] = await eslint.lintText(code, { filePath: join(root, filePath) });
    return res!.messages.filter((m) => m.ruleId === rule);
  };
  const F = 'packages/features/alpha/src/__lint__.ts';

  it('패키지 이름으로 다른 기능을 import하면 잡는다', async () => {
    expect(
      await lint(
        "import x from '@uma/feature-example';\nexport { x };",
        F,
        'no-restricted-imports',
      ),
    ).toHaveLength(1);
    expect(
      await lint(
        "import { m } from '@uma/feature-example/src/store.ts';\nexport { m };",
        F,
        'no-restricted-imports',
      ),
    ).toHaveLength(1);
  });
  it('상대 경로로 다른 기능에 들어가면 잡는다', async () => {
    expect(
      await lint(
        "import { b } from '../../beta/src/selectors.ts';\nexport { b };",
        F,
        'no-restricted-imports',
      ),
    ).toHaveLength(1);
  });
  it('@uma/feature-<id>/selectors는 허용', async () => {
    expect(
      await lint(
        "import { memoText } from '@uma/feature-example/selectors';\nexport { memoText };",
        F,
        'no-restricted-imports',
      ),
    ).toHaveLength(0);
  });
  it('selectors.ts에서 store를 쓰면 잡는다', async () => {
    const code =
      'declare const s: { set(v: number): void; value: number };\nexport const a = () => s.set(1);\nexport const b = () => { s.value = 2; };';
    expect(
      await lint(code, 'packages/features/alpha/src/selectors.ts', 'no-restricted-syntax'),
    ).toHaveLength(2);
  });
});
