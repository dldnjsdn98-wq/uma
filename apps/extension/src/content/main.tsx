import { render } from 'preact';
import { getTheme, themeToCss, DEFAULT_THEME_ID } from '@uma/ui';
import uiCss from '@uma/ui/styles.css?inline';
import panelCss from './panel.css?inline';
import { App } from './App.tsx';
import { createPageEnv } from './env.ts';

/**
 * 콘텐츠 스크립트 진입점. Shadow DOM 안에 띄워 인벤 페이지 스타일과 서로 섞이지 않게 한다.
 * 테마 변수는 :root 대신 .uma-ext 바깥 상자에 건다.
 */
const HOST_ID = 'uma-inven-friend-filter';

export function mount(doc: Document = document): HTMLElement | null {
  if (doc.getElementById(HOST_ID)) return null;
  const host = doc.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  const theme = themeToCss(getTheme(DEFAULT_THEME_ID)).replaceAll(':root', '.uma-ext');
  style.textContent = `${theme}\n${uiCss}\n${panelCss}`;
  const root = doc.createElement('div');
  root.className = 'uma-ext';
  shadow.append(style, root);
  doc.body.append(host);
  render(<App env={createPageEnv(doc, host)} />, root);
  return host;
}

mount();
