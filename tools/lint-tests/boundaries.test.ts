/**
 * 의존 규칙 실패 예시 테스트(T00 완료 기준 3).
 * fixtures/ 아래 가짜 패키지 구조에 일부러 규칙을 어긴 파일을 두고, 검사가 잡아내는지 확인한다.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';
import { DOMAIN_FORBIDDEN_GLOBALS } from '../../eslint.config.js';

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
      (m) =>
        m.ruleId === 'no-restricted-globals' ||
        m.ruleId === 'no-restricted-syntax' ||
        m.ruleId === 'no-undef',
    );
  };
  const D = 'packages/domain/src/__lint_example__.ts';

  it.each(DOMAIN_FORBIDDEN_GLOBALS.map((g) => g.name))('금지 전역 %s를 잡는다', async (name) => {
    expect(await lint(`export const x = () => ${name};`, D)).not.toHaveLength(0);
  });

  it.each([
    ['self.fetch', "export const x = () => self.fetch('/x');"],
    ['process.env', 'export const x = () => process.env.HOME;'],
    ['setTimeout', 'export const x = () => setTimeout(() => {}, 1);'],
    ['performance.now', 'export const x = () => performance.now();'],
    ['globalThis 접근', 'export const x = () => globalThis.crypto;'],
    ['Date.now()', 'export const x = () => Date.now();'],
    ['new Date()', 'export const x = () => new Date();'],
    ['Math.random()', 'export const x = () => Math.random();'],
  ])('금지 목록에 없는 환경 의존(%s)도 잡는다', async (_label, code) => {
    expect(await lint(code, D)).not.toHaveLength(0);
  });

  it('ES 내장(Map·JSON·Math.max·날짜 값 변환)과 타입은 통과', async () => {
    const code = [
      'export const f = (xs: readonly number[], iso: string): Record<string, number> => {',
      '  const m = new Map<string, number>([["max", Math.max(...xs)]]);',
      '  return { ...Object.fromEntries(m), t: new Date(iso).getTime(), n: JSON.parse("1") };',
      '};',
    ].join('\n');
    expect(await lint(code, 'packages/domain/src/__ok__.ts')).toHaveLength(0);
  });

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
    // 금지 전역(no-restricted-globals)과 허용 목록(no-undef)이 같이 잡을 수 있으니 줄마다 확인한다
    expect(new Set(msgs.map((m) => m.line))).toEqual(new Set([1, 2, 3, 4]));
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
  it.each(['set', 'update', 'put', 'delete', 'clear', 'reset', 'restore', 'commitRestore'])(
    'selectors.ts에서 store.%s 호출을 잡는다',
    async (method) => {
      const code = `declare const s: Record<string, () => void>;\nexport const a = () => s.${method}();`;
      expect(
        await lint(code, 'packages/features/alpha/src/selectors.ts', 'no-restricted-syntax'),
      ).toHaveLength(1);
    },
  );
  it('selectors.ts에서 store를 쓰면 잡는다', async () => {
    const code =
      'declare const s: { set(v: number): void; value: number };\nexport const a = () => s.set(1);\nexport const b = () => { s.value = 2; };';
    expect(
      await lint(code, 'packages/features/alpha/src/selectors.ts', 'no-restricted-syntax'),
    ).toHaveLength(2);
  });
});
