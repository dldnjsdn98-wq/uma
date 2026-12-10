import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { getTheme, themeToCss, DEFAULT_THEME_ID } from '@uma/ui/tokens';

/** 팝업 스타일: 디자인 토큰 CSS 변수 + 배치만(색 값은 토큰에서). */
function popupCss(): Plugin {
  return {
    name: 'uma-extension-popup-css',
    generateBundle() {
      const body = [
        'body{margin:0;width:260px;padding:var(--uma-space-4);background:var(--uma-bg);color:var(--uma-text);',
        'font-family:var(--uma-font-base);font-size:var(--uma-text-sm);line-height:var(--uma-leading)}',
        'h1{margin:0 0 var(--uma-space-2);font-size:var(--uma-text-md);font-weight:var(--uma-weight-heavy)}',
        'p{margin:0 0 var(--uma-space-3);color:var(--uma-text-muted)}',
        'a{color:var(--uma-text);font-weight:var(--uma-weight-strong)}',
        'a:focus-visible{outline:2px solid var(--uma-focus);outline-offset:2px}',
      ].join('');
      this.emitFile({
        type: 'asset',
        fileName: 'popup.css',
        source: `${themeToCss(getTheme(DEFAULT_THEME_ID))}\n${body}\n`,
      });
    },
  };
}

export default defineConfig({
  plugins: [preact(), popupCss()],
  // 콘텐츠 스크립트는 ES 모듈이 아니므로 하나의 IIFE로 묶는다.
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    minify: true,
    sourcemap: false,
    lib: {
      entry: 'src/content/main.tsx',
      formats: ['iife'],
      name: 'UmaInvenFriendFilter',
      fileName: () => 'content.js',
    },
  },
});
