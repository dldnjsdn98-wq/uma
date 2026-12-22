// @vitest-environment jsdom
import { render as preactRender } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { Dialog } from './Dialog.tsx';
import { StepDialog, type StepDialogStep } from './StepDialog.tsx';

afterEach(cleanup);

const steps: StepDialogStep[] = [
  { icon: 'users', title: '하나', body: '첫 단계' },
  { icon: 'target', title: '둘', body: '둘째 단계' },
  { icon: 'tree', title: '셋', body: '마지막 단계' },
];

describe('StepDialog', () => {
  it('다음·이전으로 옮기고 마지막에 시작하기 → done', () => {
    const onClose = vi.fn();
    render(<StepDialog open steps={steps} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: '하나' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이전' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(screen.getByRole('dialog', { name: '둘' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    expect(screen.getByRole('dialog', { name: '하나' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(screen.getByRole('dialog', { name: '셋' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '시작하기' }));
    expect(onClose).toHaveBeenCalledWith('done');
  });

  it('건너뛰기와 Esc는 skip', () => {
    const onClose = vi.fn();
    render(<StepDialog open steps={steps} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
    expect(onClose).toHaveBeenLastCalledWith('skip');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenLastCalledWith('skip');
  });

  it('포커스는 다음 버튼에, 단계는 스크린리더에 알린다, 방향키로 옮긴다', () => {
    render(<StepDialog open steps={steps} onClose={() => {}} />);
    const next = screen.getByRole('button', { name: '다음' });
    expect(document.activeElement).toBe(next);
    expect(screen.getByText('1단계, 전체 3단계').getAttribute('aria-live')).toBe('polite');
    fireEvent.keyDown(next, { key: 'ArrowRight' });
    expect(screen.getByText('2단계, 전체 3단계')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('다음');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    expect(screen.getByRole('dialog', { name: '하나' })).toBeTruthy();
  });

  it('뜨자마자 누른 →도 듣는다(화면이 그려진 뒤 하는 초기화가 되돌리지 않게)', async () => {
    // testing-library의 render는 effect까지 끝내 버려서, 실제처럼 effect 전에 키를 누르려고 직접 그린다
    const root = document.createElement('div');
    preactRender(<StepDialog open steps={steps} onClose={() => {}} />, root);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.getByRole('dialog', { name: '둘' })).toBeTruthy();
    preactRender(null, root);
  });

  it('본문이나 배경을 눌러 포커스가 버튼을 떠나도 방향키로 옮긴다', () => {
    render(<StepDialog open steps={steps} onClose={() => {}} />);
    // 본문을 누르면 대화상자 자체가, 배경을 누르면 문서(body)가 키를 받는다
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    expect(screen.getByRole('dialog', { name: '둘' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getByRole('dialog', { name: '셋' })).toBeTruthy();
    // 끝에서는 그대로
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(screen.getByRole('dialog', { name: '둘' })).toBeTruthy();
  });

  it('입력칸 안의 방향키, 조합키, 다른 대화상자의 키는 뺏지 않는다', () => {
    render(
      <>
        <StepDialog
          open
          steps={[{ title: '하나', body: <input aria-label="이름" /> }, ...steps.slice(1)]}
          onClose={() => {}}
        />
        <Dialog open onClose={() => {}} title="위">
          <button>확인</button>
        </Dialog>
      </>,
    );
    fireEvent.keyDown(screen.getByLabelText('이름'), { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getByRole('button', { name: '다음' }), {
      key: 'ArrowRight',
      altKey: true,
    });
    fireEvent.keyDown(screen.getByRole('button', { name: '확인' }), { key: 'ArrowRight' });
    // 위 대화상자의 배경을 눌러 포커스가 문서로 빠져도 가려진 단계는 넘어가지 않는다
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: '하나' })).toBeTruthy();
  });

  it('닫았다 다시 열면 처음부터', () => {
    const { rerender } = render(<StepDialog open steps={steps} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    rerender(<StepDialog open={false} steps={steps} onClose={() => {}} />);
    rerender(<StepDialog open steps={steps} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: '하나' })).toBeTruthy();
  });

  it('문구를 바꿀 수 있고, 닫혀 있으면 그리지 않는다', () => {
    const { rerender } = render(
      <StepDialog open={false} steps={steps} onClose={() => {}} labels={{ next: 'Next' }} />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<StepDialog open steps={steps} onClose={() => {}} labels={{ next: 'Next' }} />);
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
  });
});
