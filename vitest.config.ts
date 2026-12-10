import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

// 컴포넌트·DOM 테스트는 파일 맨 위에 `// @vitest-environment jsdom`을 적는다.
export default defineConfig({
  plugins: [preact()],
  test: {
    include: [
      'packages/**/*.test.{ts,tsx}',
      'apps/**/src/**/*.test.{ts,tsx}',
      'tools/**/*.test.{ts,mts}',
    ],
    exclude: ['**/node_modules/**', 'legacy/**', '**/fixtures/**'],
    environment: 'node',
    css: false,
    restoreMocks: true,
  },
});
