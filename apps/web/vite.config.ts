import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { umaStatic } from '@uma/tool-vite-static';

export default defineConfig({
  // umaStatic: T01 데이터·이미지를 data/·assets/로 서빙·복사
  plugins: [preact(), umaStatic()],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0') },
  // Cloudflare Pages 등 하위 경로에 올려도 동작하게 상대 경로로 빌드한다.
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    target: 'es2022',
  },
});
