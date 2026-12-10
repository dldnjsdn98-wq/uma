/**
 * 앱 아이콘 만들기: build/icon.svg → build/icon.png(1024px). SUIT 글꼴을 넣어 그린다.
 * electron-builder가 이 PNG로 Windows .ico·macOS .icns를 만든다.
 *   node apps/desktop/scripts/make-icon.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const font = readFileSync(at('../../../packages/assets/fonts/SUIT-Variable.woff2')).toString(
  'base64',
);
const svg = readFileSync(at('../build/icon.svg'), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(
  `<style>@font-face{font-family:'SUIT Variable';src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}` +
    `html,body{margin:0;background:transparent}svg{display:block;width:1024px;height:1024px}</style>${svg}`,
);
await page.evaluate(() => document.fonts.ready);
await page.locator('svg').screenshot({ path: at('../build/icon.png'), omitBackground: true });
await browser.close();
