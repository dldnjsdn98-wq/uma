import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import preact from '@preact/preset-vite';
import { resolveAppVersion, umaStatic } from '@uma/tool-vite-static';

// 설정 > 정보에 보이는 버전(tools/vite-static/app-version.ts). main은 preload로 넘기고, 렌더러는 다리가 없을 때 쓴다.
const appVersion = JSON.stringify(resolveAppVersion());

export default defineConfig({
  main: {
    define: { __APP_VERSION__: appVersion },
    build: { outDir: 'out/main' },
  },
  preload: {
    build: {
      outDir: 'out/preload',
      // sandbox 미리 읽기 스크립트는 CommonJS 한 파일이어야 한다.
      rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [preact(), umaStatic()],
    define: { __APP_VERSION__: appVersion },
    build: {
      outDir: 'out/renderer',
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          // 오버레이 창(T15): 셸·저장소 없이 육성 도우미 요약만 그리는 작은 진입점
          overlay: resolve(__dirname, 'src/renderer/overlay.html'),
        },
      },
    },
  },
});
