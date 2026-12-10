import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { umaStatic } from '@uma/tool-vite-static';

// 안드로이드 WebView에 넣을 공용 렌더러 번들. index.html = 앱, overlay.html = 떠 있는 패널(작은 WebView).
export default defineConfig({
  plugins: [preact(), umaStatic()],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0') },
  base: './',
  server: { port: 5175, strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        overlay: resolve(import.meta.dirname, 'overlay.html'),
      },
    },
  },
});
