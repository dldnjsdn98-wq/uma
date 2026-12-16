// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/preact';
import { render } from 'preact';
import { showStartupError, startupErrorKind, StorageOpenError } from './startup-error.tsx';

describe('시작 실패 화면', () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
  });

  it('흰 화면 대신 안내·다시 시도·자세히를 보여 준다', () => {
    const root = document.createElement('div');
    document.body.append(root);
    showStartupError(root, new TypeError('x is not a function'));
    expect(screen.getByText('앱을 시작하지 못했어요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '자세히' })).toBeTruthy();
    render(null, root);
  });

  it('저장소를 여는 단계의 오류만 저장소 문제로 알리고, 공간 부족은 따로 알린다', () => {
    expect(startupErrorKind(new StorageOpenError(new DOMException('x', 'SecurityError')))).toBe(
      'storage',
    );
    expect(
      startupErrorKind(new StorageOpenError(new DOMException('x', 'QuotaExceededError'))),
    ).toBe('quota');
    // 기능 시작 중 난 DOMException은 저장소 문제가 아니다
    expect(startupErrorKind(new DOMException('x', 'InvalidStateError'))).toBe('other');
    expect(startupErrorKind(new TypeError('x'))).toBe('other');
  });
});
