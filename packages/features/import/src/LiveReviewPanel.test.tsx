// @vitest-environment jsdom
/** 실시간 검토 패널의 "보유에 없던 N종" 칩과 도움말(CAP-03) */
import { signal } from '@preact/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type { RecognitionEvent } from '@uma/schema/capture';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { catalog } from './catalog.ts';
import { LiveReviewPanel } from './LiveReviewPanel.tsx';
import { applyEvent, emptyLive } from './live-review.ts';
import { live } from './live-state.ts';

// 빈 보유를 다 읽은 상태
vi.mock('@uma/feature-collection/selectors', async (original) => ({
  ...(await original<object>()),
  ownership: { ready: signal(true), all: () => ({ cards: new Set(), ssr: new Map() }) },
}));

type Runtime = Parameters<typeof initRuntime>[0];
const card = (id: string): RecognitionEvent => ({
  type: 'candidate',
  at: 0,
  target: 'cards',
  key: id,
  alternatives: [{ id, score: 1, count: 40 }],
  seen: 1,
});
const loadCatalog = (krDate: string | null) => {
  catalog.value = {
    view: {
      cards: [{ id: '100101', dates: { jpDate: '2021-01-01', krDate, krEstimated: '2099-01-01' } }],
      supports: [],
    },
    byId: { cards: new Map(), supports: new Map() },
    items: { cards: [], supports: [] },
  } as unknown as typeof catalog.value;
};

beforeAll(() => {
  const platform = { kind: 'web', has: () => false } as unknown as Runtime['platform'];
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  live.value = applyEvent(emptyLive(), card('100101'));
});
afterEach(cleanup);

describe('보유에 없던 N종', () => {
  it.each([
    ['출시된 후보', '2022-06-20', false],
    ['미출시 후보', null, true],
  ])('%s: 칩을 누르면 무엇을 하는지 도움말이 알려 준다(D63)', (_, krDate, unreleased) => {
    loadCatalog(krDate);
    render(<LiveReviewPanel />);
    const chip = screen.getByRole('button', { name: '보유에 없던 1종' });
    // 폰에서 읽을 수 없는 title에는 설명을 두지 않는다
    expect(chip.hasAttribute('title')).toBe(false);
    const beside = within(chip.nextElementSibling as HTMLElement);
    fireEvent.click(beside.getByRole('button', { name: '도움말' }));
    const help = beside.getByRole('tooltip').textContent;
    expect(help).toContain('눌러서 이것만 모아 봐요');
    expect(help?.includes('미출시')).toBe(unreleased);
  });
});
