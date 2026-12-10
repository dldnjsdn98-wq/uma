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
