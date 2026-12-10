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
    // 순수 계산 패키지: DOM·브라우저 API 금지
    files: ['packages/domain/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.es2023 } },
    rules: {
      'no-restricted-globals': ['error', ...DOMAIN_FORBIDDEN_GLOBALS],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.name='globalThis'][property.name=/^(window|document|localStorage|indexedDB|fetch|navigator)$/]",
          message: 'packages/domain은 순수 함수만 둡니다(DOM·브라우저 API 금지).',
        },
      ],
    },
  },
);
