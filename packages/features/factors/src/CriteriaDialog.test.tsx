// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { initRuntime, persisted } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { m } from './messages.ts';
import { prefsStore } from './store.ts';

const storage = createStorage(createMemoryBackend());
await storage.register([prefsStore]);
initRuntime({ storage, platform: { kind: 'web' } } as never);
const { CriteriaDialog } = await import('./CriteriaDialog.tsx');
const prefs = persisted(prefsStore);

beforeAll(async () => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  await waitFor(() => expect(prefs.loaded.value).toBe(true));
  await prefs.update((v) => ({
    ...v,
    criteria: { minSkills: 1, minHidden: 0, required: [{ name: '스피드', stars: 3 }] },
  }));
});

describe('판정 기준 창', () => {
  it('열자마자 넣은 값이 남고, 다시 열면 저장된 값으로 시작한다(D156)', async () => {
    const root = document.body.appendChild(document.createElement('div'));
    const onClose = vi.fn();
    const show = (open: boolean) => render(<CriteriaDialog open={open} onClose={onClose} />, root);
    const minSkills = () => screen.getByLabelText<HTMLInputElement>(m.criteriaDialog.minSkills);
    const required = () => screen.getByLabelText<HTMLTextAreaElement>(m.criteriaDialog.required);
    const later = () => new Promise((r) => setTimeout(r, 200));

    show(false);
    // act를 거치지 않아 effect가 돌기 전에 넣는다
    show(true);
    expect(required().value).toBe('스피드 3');
    fireEvent.input(minSkills(), { target: { value: '7' } });
    await later();
    expect(minSkills().value).toBe('7');

    // 저장하지 않고 닫으면 넣던 값은 버린다
    show(false);
    show(true);
    await later();
    expect(minSkills().value).toBe('1');

    fireEvent.input(required(), { target: { value: '중거리 2' } });
    await later();
    fireEvent.click(screen.getByRole('button', { name: m.criteriaDialog.save }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(prefs.value.value.criteria).toEqual({
      minSkills: 1,
      minHidden: 0,
      required: [{ name: '중거리', stars: 2 }],
    });
    render(null, root);
    root.remove();
  });
});
