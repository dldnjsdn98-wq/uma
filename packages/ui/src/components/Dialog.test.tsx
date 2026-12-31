// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { Drawer } from './Drawer.tsx';
import { Dialog, openDialogCount } from './Dialog.tsx';
import { Picker } from './Picker.tsx';

function Nested() {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <button onClick={() => setOuter(true)}>열기</button>
      <Dialog open={outer} onClose={() => setOuter(false)} title="바깥">
        <button onClick={() => setInner(true)}>안쪽 열기</button>
        <input aria-label="바깥 입력" />
        <Dialog open={inner} onClose={() => setInner(false)} title="안쪽">
          <button>안쪽 버튼</button>
        </Dialog>
      </Dialog>
    </>
  );
}

const esc = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
const tab = (shift = false) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey: shift });

const back = () => {
  const e = new CustomEvent('uma:back', { cancelable: true });
  act(() => {
    window.dispatchEvent(e);
  });
  return e.defaultPrevented;
};

describe('Dialog', () => {
  afterEach(cleanup);

  it('시스템 뒤로가기(uma:back)는 맨 위 층만 닫고, 열린 층이 없으면 처리하지 않는다', () => {
    render(<Nested />);
    fireEvent.click(screen.getByText('열기'));
    fireEvent.click(screen.getByText('안쪽 열기'));
    expect(back()).toBe(true);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(back()).toBe(true);
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);
    expect(back()).toBe(false);
  });

  it('ESC는 맨 위 대화상자만 닫는다(중첩)', () => {
    render(<Nested />);
    fireEvent.click(screen.getByText('열기'));
    fireEvent.click(screen.getByText('안쪽 열기'));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    expect(openDialogCount()).toBe(2);

    esc();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: '바깥' })).toBeTruthy();

    esc();
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);
    expect(openDialogCount()).toBe(0);
  });

  it('닫으면 열기 전 포커스로 돌아간다', () => {
    render(<Nested />);
    const opener = screen.getByText('열기');
    opener.focus();
    fireEvent.click(opener);
    const innerOpener = screen.getByText('안쪽 열기');
    innerOpener.focus();
    fireEvent.click(innerOpener);
    expect(screen.getByRole('dialog', { name: '안쪽' }).contains(document.activeElement)).toBe(
      true,
    );
    esc();
    expect(document.activeElement).toBe(innerOpener);
    esc();
    expect(document.activeElement).toBe(opener);
  });

  it('열리면 첫 포커스 가능 요소로, Tab은 안에서만 돈다', () => {
    render(<Nested />);
    fireEvent.click(screen.getByText('열기'));
    const dialog = screen.getByRole('dialog', { name: '바깥' });
    // 처음 포커스는 본문 첫 요소. Tab 순서: 닫기(헤더) → 안쪽 열기 → 바깥 입력
    const close = screen.getByRole('button', { name: '닫기' });
    expect(document.activeElement).toBe(screen.getByText('안쪽 열기'));
    const input = screen.getByLabelText('바깥 입력');
    input.focus();
    tab();
    expect(document.activeElement).toBe(close);
    tab(true);
    expect(document.activeElement).toBe(input);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  /** 본문은 0~100px, 나머지 요소는 bottom까지 내려온 것으로 잰다(jsdom은 자리를 모두 0으로 준다) */
  const layOut = (bottom: number) =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return new DOMRect(0, 0, 100, this.matches('[class$="__body"]') ? 100 : bottom);
    });

  it.each([
    ['보이면 첫 요소', 100, '동의'],
    ['접힌 아래에 있으면 본문', 101, '긴 글동의'],
  ])('처음 포커스: 첫 요소가 %s', (_, bottom, text) => {
    layOut(bottom);
    for (const Layer of [Dialog, Drawer]) {
      render(
        <Layer open onClose={() => {}} title="안내">
          긴 글<button>동의</button>
        </Layer>,
      );
      expect(document.activeElement?.textContent).toBe(text);
      cleanup();
    }
  });

  it('본문에 포커스가 있을 때 앞에 갈 곳이 없으면 Shift+Tab은 끝으로 돈다', () => {
    layOut(101);
    render(
      <Dialog
        open
        onClose={() => {}}
        title="안내"
        dismissible={false}
        footer={<button>확인</button>}
      >
        긴 글<button>동의</button>
      </Dialog>,
    );
    tab(true);
    expect(document.activeElement?.textContent).toBe('확인');
  });

  it('dismissible=false면 ESC로 닫히지 않는다', () => {
    let closed = 0;
    render(
      <Dialog open onClose={() => closed++} title="진행 중" dismissible={false}>
        <button>계속</button>
      </Dialog>,
    );
    esc();
    expect(closed).toBe(0);
    expect(screen.queryByRole('button', { name: '닫기' })).toBeNull();
  });

  it('배경을 누르면 닫힌다', () => {
    let closed = 0;
    render(
      <Dialog open onClose={() => closed++} title="배경">
        내용
      </Dialog>,
    );
    fireEvent.mouseDown(document.querySelector('.uma-dialog-backdrop')!);
    expect(closed).toBe(1);
  });

  it('대화상자 안 선택기에서 ESC는 검색어만 지우고, 한 번 더 누르면 대화상자를 닫는다', () => {
    function WithPicker() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog open={open} onClose={() => setOpen(false)} title="고르기">
          <Picker
            label="말 검색"
            options={[{ value: 'a', label: '스페셜 위크' }]}
            value={null}
            onChange={() => {}}
          />
        </Dialog>
      );
    }
    render(<WithPicker />);
    const input = screen.getByRole('combobox', { name: '말 검색' });
    input.focus();
    fireEvent.input(input, { target: { value: '스페' } });
    esc();
    expect((input as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('dialog')).not.toBeNull();
    esc();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('드로어 옆에 뜬 확인 대화상자는 자기 제목으로 읽힌다(id가 겹치지 않음)', () => {
    function Host() {
      const [confirm, setConfirm] = useState(false);
      return (
        <div>
          <Drawer open onClose={() => {}} title="상세">
            <button onClick={() => setConfirm(true)}>삭제</button>
          </Drawer>
          <Dialog open={confirm} onClose={() => {}} title="삭제할까요?">
            <button>확인</button>
          </Dialog>
        </div>
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByText('삭제'));
    // aria-labelledby가 실제로 가리키는 글자로 찾는다
    expect(screen.getAllByRole('dialog', { name: '상세' })).toHaveLength(1);
    expect(screen.getAllByRole('dialog', { name: '삭제할까요?' })).toHaveLength(1);
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
