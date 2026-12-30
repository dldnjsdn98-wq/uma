// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { pageItems } from './Pagination.tsx';
import { Popover } from './Popover.tsx';
import { Picker } from './Picker.tsx';
import { ProgressBar } from './ProgressBar.tsx';
import { Segmented, Tabs } from './Tabs.tsx';
import { HelpIcon } from './Tooltip.tsx';
import { act } from 'preact/test-utils';

afterEach(cleanup);

describe('pageItems', () => {
  it('처음·끝·주변만 보이고 나머지는 생략', () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(5, 10)).toEqual([1, 'gap', 4, 5, 6, 'gap', 10]);
    expect(pageItems(1, 10)).toEqual([1, 2, 'gap', 10]);
    expect(pageItems(3, 10)).toEqual([1, 2, 3, 4, 'gap', 10]); // 한 칸 틈은 숫자로
    expect(pageItems(1, 0)).toEqual([]);
  });
});

const OPTS = [
  { value: 'sw', label: '스페셜 위크', keywords: ['Special Week'] },
  { value: 'ss', label: '사일런스 스즈카' },
  { value: 'tt', label: '토카이 테이오' },
];

function PickerHost() {
  const [v, setV] = useState<string | null>(null);
  return (
    <>
      <Picker label="캐릭터" options={OPTS} value={v} onChange={setV} />
      <output data-testid="value">{v}</output>
    </>
  );
}

describe('Picker', () => {
  it('초성으로 걸러 Enter로 고른다', () => {
    render(<PickerHost />);
    const input = screen.getByRole('combobox', { name: '캐릭터' });
    fireEvent.input(input, { target: { value: 'ㅌㅋㅇ' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('value').textContent).toBe('tt');
  });

  it('↓↑로 옮기고 별칭으로도 찾는다', () => {
    render(<PickerHost />);
    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('value').textContent).toBe('ss');
    fireEvent.input(input, { target: { value: 'special' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['스페셜 위크']);
  });

  it('popover: 고른 뒤 포커스가 남은 채 다시 치면 목록이 다시 뜬다', () => {
    const onChange = vi.fn();
    render(
      <Picker
        label="카드"
        mode="popover"
        options={[
          { value: 'a', label: '가속' },
          { value: 'b', label: '회복' },
        ]}
        value={null}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    fireEvent.input(input, { target: { value: '가속' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('a');
    expect(screen.queryByRole('listbox')).toBeNull();
    // 포커스를 옮기지 않고 이어서 친다
    fireEvent.input(input, { target: { value: '회복' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['회복']);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('b');
  });

  it('한글 조합을 끝내는 Enter로는 고르지 않는다', () => {
    const onChange = vi.fn();
    render(
      <Picker
        label="카드"
        options={[{ value: 'a', label: '가속' }]}
        value={null}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('결과가 없으면 안내', () => {
    render(<PickerHost />);
    fireEvent.input(screen.getByRole('combobox'), { target: { value: '없는이름' } });
    expect(screen.getByText('찾는 항목이 없습니다')).toBeTruthy();
  });
});

describe('Tabs', () => {
  it('방향키로 옮기면 선택된다(비활성 건너뜀)', () => {
    function Host() {
      const [v, setV] = useState('a');
      return (
        <Tabs
          label="t"
          value={v}
          onChange={setV}
          items={[
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B', disabled: true },
            { value: 'c', label: 'C' },
          ]}
        >
          패널 {v}
        </Tabs>
      );
    }
    render(<Host />);
    const a = screen.getByRole('tab', { name: 'A' });
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'C' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('패널 c');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'A' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('HelpIcon', () => {
  it('누르면 열리고 ESC로 닫힌다', () => {
    render(<HelpIcon>설명</HelpIcon>);
    const btn = screen.getByRole('button', { name: '도움말' });
    const tip = screen.getByRole('tooltip', { hidden: true });
    expect(tip.hidden).toBe(true);
    fireEvent.click(btn);
    expect(tip.hidden).toBe(false);
    fireEvent.keyDown(btn, { key: 'Escape' });
    expect(tip.hidden).toBe(true);
  });

  describe('입력 방식별', () => {
    const setup = () => {
      render(
        <>
          <HelpIcon>설명</HelpIcon>
          <span>바깥</span>
          <button>다음</button>
        </>,
      );
      const btn = screen.getByRole('button', { name: '도움말' });
      const tip = screen.getByRole('tooltip', { hidden: true });
      return { btn, anchor: btn.parentElement!, tip };
    };
    const pointer = (el: Element, type: string, pointerType: string) =>
      act(() => {
        // enter·leave는 버블하지 않는다
        const bubbles = !/enter|leave/.test(type);
        const e = new MouseEvent(type, { bubbles, composed: true });
        Object.defineProperty(e, 'pointerType', { value: pointerType });
        el.dispatchEvent(e);
      });
    /** 초점이 키보드로 왔는지(:focus-visible)는 브라우저가 정한다. jsdom에서는 정해 준다 */
    const focus = (btn: HTMLElement, visible: boolean) => {
      const matches = btn.matches.bind(btn);
      vi.spyOn(btn, 'matches').mockImplementation((q) =>
        q === ':focus-visible' ? visible : matches(q),
      );
      act(() => btn.focus());
    };
    /** 크롬이 터치 한 번에 보내는 사건 순서(실제 브라우저에서 적어 옴). 가짜 마우스 사건과 초점이 섞여 있다 */
    const tap = (btn: HTMLElement, anchor: Element) => {
      for (const t of ['pointerenter', 'pointerdown', 'pointerleave'])
        pointer(t === 'pointerdown' ? btn : anchor, t, 'touch');
      act(() => void anchor.dispatchEvent(new MouseEvent('mouseenter')));
      fireEvent.mouseDown(btn);
      if (document.activeElement !== btn) focus(btn, false);
      fireEvent.click(btn);
    };

    it('터치: 누르면 열리고 다시 누르면 닫힌다', () => {
      const { btn, anchor, tip } = setup();
      const states = Array.from({ length: 4 }, () => (tap(btn, anchor), !tip.hidden));
      expect(states).toEqual([true, false, true, false]);
      tap(btn, anchor);
      pointer(screen.getByText('바깥'), 'pointerdown', 'touch');
      pointer(screen.getByText('바깥'), 'pointercancel', 'touch'); // 스크롤이 시작됐다
      expect(tip.hidden).toBe(false);
      pointer(screen.getByText('바깥'), 'pointerdown', 'touch');
      pointer(screen.getByText('바깥'), 'pointerup', 'touch');
      expect(tip.hidden).toBe(true);
    });

    it('마우스: 올리면 열리고 벗어나면 닫힌다. 누르면 벗어나도 남는다', () => {
      const { btn, anchor, tip } = setup();
      pointer(anchor, 'pointerenter', 'mouse');
      expect(tip.hidden).toBe(false);
      pointer(anchor, 'pointerleave', 'mouse');
      expect(tip.hidden).toBe(true);
      pointer(anchor, 'pointerenter', 'mouse');
      fireEvent.click(btn);
      pointer(anchor, 'pointerleave', 'mouse');
      expect(tip.hidden).toBe(false);
    });

    it('키보드: 초점이 오면 열리고 떠나면 닫힌다', () => {
      const { btn, tip } = setup();
      focus(btn, true);
      expect(tip.hidden).toBe(false);
      act(() => btn.blur());
      expect(tip.hidden).toBe(true);
    });

    it('눌러 고정한 것은 초점이 다른 요소로 가면 닫히고, 창을 바꿀 때는 남는다(D75)', () => {
      const { btn, tip } = setup();
      focus(btn, false);
      fireEvent.click(btn);
      // 창을 바꾸면 blur는 오지만 activeElement는 그대로다(크롬에서 적어 옴)
      fireEvent.blur(btn, { relatedTarget: null });
      expect(tip.hidden).toBe(false);
      act(() => screen.getByRole('button', { name: '다음' }).focus());
      expect(tip.hidden).toBe(true);
    });

    it('눌러 고정한 것은 문서 끝에서 브라우저 쪽으로 나가도 닫힌다(D81)', () => {
      const { btn, tip } = setup();
      focus(btn, false);
      fireEvent.click(btn);
      act(() => btn.blur()); // relatedTarget 없이 activeElement가 비워진다
      expect(tip.hidden).toBe(true);
    });
  });
});

describe('Shadow DOM 안(크롬 확장 패널)', () => {
  // 문서에서 들은 이벤트의 target은 그림자 바깥 요소로 바뀌어 온다
  const press = (el: Element) => {
    el.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    fireEvent.click(el);
  };
  function shadowHost() {
    const host = document.createElement('div');
    document.body.append(host);
    const box = document.createElement('div');
    host.attachShadow({ mode: 'open' }).append(box);
    return { host, box };
  }

  it('HelpIcon: 다시 누르면 닫히고, 바깥을 누르면 닫힌다', () => {
    const { host, box } = shadowHost();
    render(<HelpIcon>설명</HelpIcon>, { container: box });
    const btn = box.querySelector('button')!;
    const tip = box.querySelector<HTMLElement>('[role="tooltip"]')!;
    press(btn);
    expect(tip.hidden).toBe(false);
    press(btn);
    expect(tip.hidden).toBe(true);
    press(btn);
    expect(tip.hidden).toBe(false);
    act(() => press(document.body));
    expect(tip.hidden).toBe(true);
    host.remove();
  });

  it('Popover: 안쪽을 눌러도 닫히지 않고, 여는 버튼을 다시 누르면 닫힌다', () => {
    const { host, box } = shadowHost();
    render(
      <Popover trigger={<button>보기</button>} label="보기 설정">
        <button>조밀</button>
      </Popover>,
      { container: box },
    );
    const trigger = box.querySelector('button')!;
    const panel = () => box.querySelector('[role="dialog"]');
    press(trigger);
    act(() => press(panel()!.querySelector('button')!));
    expect(panel()).not.toBeNull();
    press(trigger);
    expect(panel()).toBeNull();
    host.remove();
  });
});

describe('Segmented 방향키', () => {
  afterEach(cleanup);

  it('비활성 항목은 건너뛰고, 끝에서는 처음으로 돈다', () => {
    let value: 'a' | 'b' | 'c' = 'a';
    const onChange = (v: 'a' | 'b' | 'c') => (value = v);
    const items = [
      { value: 'a' as const, label: '가' },
      { value: 'b' as const, label: '나', disabled: true },
      { value: 'c' as const, label: '다' },
    ];
    const { rerender } = render(
      <Segmented items={items} value={value} onChange={onChange} label="고르기" />,
    );
    fireEvent.keyDown(screen.getByRole('radio', { name: '가' }), { key: 'ArrowRight' });
    expect(value).toBe('c');
    rerender(<Segmented items={items} value={value} onChange={onChange} label="고르기" />);
    fireEvent.keyDown(screen.getByRole('radio', { name: '다' }), { key: 'ArrowRight' });
    expect(value).toBe('a');
    rerender(<Segmented items={items} value={value} onChange={onChange} label="고르기" />);
    fireEvent.keyDown(screen.getByRole('radio', { name: '가' }), { key: 'ArrowLeft' });
    expect(value).toBe('c');
  });
});

describe('Tabs 넘침', () => {
  it('고른 탭이 탭 줄 밖에 있으면 탭 줄만 가로로 스크롤한다', () => {
    const { container, rerender } = render(
      <Tabs
        items={[
          { value: 'a', label: '대회' },
          { value: 'b', label: '시나리오' },
        ]}
        value="a"
        onChange={() => {}}
      />,
    );
    const row = container.querySelector<HTMLElement>('.uma-tabs__list')!;
    const tabs = row.querySelectorAll<HTMLElement>('[role="tab"]');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(tabs[1]!, 'offsetLeft', { configurable: true, value: 260 });
    Object.defineProperty(tabs[1]!, 'offsetWidth', { configurable: true, value: 80 });
    rerender(
      <Tabs
        items={[
          { value: 'a', label: '대회' },
          { value: 'b', label: '시나리오' },
        ]}
        value="b"
        onChange={() => {}}
      />,
    );
    expect(row.scrollLeft).toBe(260 + 80 + 24 - 200);
  });
});

describe('ProgressBar', () => {
  it('라벨이 글자가 아니어도 보이는 라벨로 읽고, 라벨이 없으면 이름을 붙이지 않는다', () => {
    render(
      <>
        <ProgressBar label="탐색" value={30} />
        <ProgressBar label={<b>도달도</b>} value={80} />
        <ProgressBar value={10} />
      </>,
    );
    expect(screen.getByRole('progressbar', { name: '탐색' }).getAttribute('aria-valuetext')).toBe(
      '30%',
    );
    expect(screen.getByRole('progressbar', { name: '도달도' })).toBeTruthy();
    expect(screen.getAllByRole('progressbar')[2]!.hasAttribute('aria-labelledby')).toBe(false);
  });
});
