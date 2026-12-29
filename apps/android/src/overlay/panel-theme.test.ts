// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import type { OverlayHost } from './protocol.ts';

vi.mock('@uma/feature-training/overlay', () => ({ mountTrainingOverlay: vi.fn() }));

it('패널은 네이티브가 알려 준 밝기를 따른다(D342)', async () => {
  document.body.innerHTML = '<div id="imports"></div><div id="overlay"></div>';
  let receive: (e: { data: string }) => void = () => {};
  const postMessage = vi.fn();
  window.UmaOverlayHost = {
    postMessage,
    addEventListener: (_, cb) => void (receive = cb),
    removeEventListener: () => {},
  } satisfies OverlayHost;
  await import('./main.tsx');
  expect(postMessage).toHaveBeenLastCalledWith('{"type":"ready"}');
  const theme = (dark: boolean) => {
    receive({
      data: JSON.stringify({
        type: 'state',
        open: true,
        clickThrough: false,
        dark,
        expanded: false,
      }),
    });
    return document.documentElement.dataset.theme;
  };
  expect(theme(false)).toBe('light');
  expect(theme(true)).toBe('dark');
  expect(theme(false)).toBe('light');
});
