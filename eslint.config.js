// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/** packages/domain에서 금지하는 브라우저·DOM 전역(순수 함수만) */
export const DOMAIN_FORBIDDEN_GLOBALS = [
  'window',
  'document',
  'navigator',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'fetch',
  'XMLHttpRequest',
  'Image',
  'HTMLElement',
  'HTMLCanvasElement',
  'OffscreenCanvas',
  'Worker',
  'requestAnimationFrame',
  'alert',
  'confirm',
].map((name) => ({
  name,
  message: 'packages/domain은 순수 함수만 둡니다(DOM·브라우저 API 금지).',
}));

/**
 * domain에서 쓸 수 있는 전역: ES 내장만. 앞 설정이 넣은 브라우저·Node 전역은 'off'로 지워서
 * `self.fetch`·`process` 같은 것도 no-undef로 잡힌다(금지 목록에 없는 이름까지 막는 허용 목록).
 */
const DOMAIN_GLOBALS = {
  ...Object.fromEntries(
    Object.keys({ ...globals.browser, ...globals.node }).map((k) => [
      k,
      /** @type {const} */ ('off'),
    ]),
  ),
  ...globals.es2023,
};

const PURE_MESSAGE =
  'packages/domain은 순수 함수만 둡니다. 시계·난수는 호출자가 값으로 넘겨 주세요.';

/** domain에서 막는 구문: 전역 객체 접근, 시계·난수 */
export const DOMAIN_FORBIDDEN_SYNTAX = [
  {
    selector: "MemberExpression[object.name='globalThis']",
    message: 'packages/domain은 순수 함수만 둡니다(globalThis로 환경 API에 닿지 않기).',
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: PURE_MESSAGE,
  },
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: PURE_MESSAGE },
  {
    selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
    message: PURE_MESSAGE,
  },
];

export default tseslint.config(
  {
    ignores: [
      'legacy/**',
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/coverage/**',
      'test-results/**',
      'playwright-report/**',
      'tools/lint-tests/fixtures/**',
      // Capacitor 네이티브 프로젝트(Gradle·Kotlin, 복사된 웹 번들 포함)
      'apps/android/android/**',
      // 외부 디자인 스킬(원본 그대로 둔다)
      '.claude/skills/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.es2023 },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      // legacy/는 참고 전용
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/legacy/**'], message: 'legacy/는 import하지 않습니다.' }] },
      ],
    },
  },
  {
    files: [
      '**/*.config.{js,ts,mjs,cjs}',
      'apps/desktop/src/main/**',
      'apps/desktop/src/preload/**',
      'tools/**',
      '.dependency-cruiser.cjs',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // 데이터 파이프라인 도구(T01): 형식이 정해지지 않은 원본 JSON을 다루고 CLI로 출력한다.
    // 앱 코드가 아니라서 any·console을 허용한다(산출물은 zod 스키마로 검증됨).
    files: ['tools/build-data/**/*.{ts,mts,js,mjs}', 'tools/golden/**/*.{ts,mts,js,mjs}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': 'off',
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // 기능 간 통신: 다른 기능은 `@uma/feature-<id>/selectors`로만 읽는다(총괄 결정, T00 열린 질문 1)
    files: ['packages/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/legacy/**'], message: 'legacy/는 import하지 않습니다.' },
            {
              regex: '^@uma/feature-[^/]+(/(?!selectors$).*)?$',
              message: '다른 기능은 `@uma/feature-<id>/selectors`로만 읽습니다(그 밖에는 intent).',
            },
            {
              group: ['../../*/src/**', '../../../*/src/**', '../../../../*/src/**'],
              message:
                '다른 기능 패키지를 상대 경로로 import하지 않습니다. `@uma/feature-<id>/selectors`를 쓰세요.',
            },
          ],
        },
      ],
    },
  },
  {
    // selectors.ts는 읽기 전용: store 쓰기 금지
    files: ['packages/features/*/src/selectors.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.property.name=/^(set|update|put|delete|clear|reset|restore|commitRestore)$/]',
          message: 'selectors.ts는 읽기 전용 시그널·함수만 내보냅니다(store 쓰기 금지).',
        },
        {
          selector:
            "AssignmentExpression[left.type='MemberExpression'][left.property.name='value']",
          message: 'selectors.ts에서 시그널 값을 바꾸지 않습니다.',
        },
      ],
    },
  },
  {
    // 순수 계산 패키지: 허용 목록 방식. ES 내장 전역만 쓰고(브라우저·Node 전역은 정의되지 않음으로 잡는다),
    // 시계·난수처럼 결과가 매번 달라지는 호출도 막는다(필요하면 호출자가 값을 넘긴다).
    files: ['packages/domain/**/*.{ts,tsx}'],
    ignores: ['packages/domain/**/*.test.{ts,tsx}'],
    languageOptions: { globals: { ...DOMAIN_GLOBALS } },
    rules: {
      'no-undef': 'error',
      'no-restricted-globals': ['error', ...DOMAIN_FORBIDDEN_GLOBALS],
      'no-restricted-syntax': ['error', ...DOMAIN_FORBIDDEN_SYNTAX],
    },
  },
);
