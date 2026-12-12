// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { KrJpOffsetModel } from '@uma/schema/data';
import { KrJpSection } from './KrJpSection.tsx';

afterEach(cleanup);

/** 격차 476일 고정 모델 */
const model: KrJpOffsetModel = {
  schemaVersion: 1,
  meta: { sources: [], notes: [] },
  method: 'test',
  anchors: [{ jpDate: '2020-01-01', krDate: '2021-04-21', offsetDays: 476, support: 1 }],
  extrapolation: { krDaysPerJpDay: 1, fittedFrom: '2020-01-01', fittedTo: '2020-01-01' },
};
const loadModel = () => Promise.resolve(model);

describe('설정 > 한·일 격차(DOM-08)', () => {
  it('지금 격차를 보이고, 날짜 쌍을 넣는다(한국 날짜가 더 빠르면 막는다)', async () => {
    const onChange = vi.fn();
    render(<KrJpSection pairs={[]} onChange={onChange} loadModel={loadModel} />);
    expect(await screen.findByText('476일')).toBeTruthy();

    const add = screen.getByRole('button', { name: '날짜 쌍 추가' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText('일본 날짜'), { target: { value: '2020-06-01' } });
    fireEvent.input(screen.getByLabelText('한국 날짜'), { target: { value: '2020-05-01' } });
    expect(screen.getByRole('alert').textContent).toBe('한국 날짜가 일본 날짜보다 빨라요');
    expect(add.disabled).toBe(true);

    fireEvent.input(screen.getByLabelText('한국 날짜'), { target: { value: '2021-08-01' } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(onChange).toHaveBeenCalledWith([{ jpDate: '2020-06-01', krDate: '2021-08-01' }]);
  });

  it('넣은 쌍이 격차에 반영되고, 지울 수 있다', async () => {
    const onChange = vi.fn();
    const pair = { jpDate: '2020-06-01', krDate: '2021-08-01' };
    render(<KrJpSection pairs={[pair]} onChange={onChange} loadModel={loadModel} />);
    expect(await screen.findByText('426일')).toBe(screen.getByTestId('krjp-gap'));
    expect(screen.getByText('+426일')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2020-06-01 날짜 쌍 지우기' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
