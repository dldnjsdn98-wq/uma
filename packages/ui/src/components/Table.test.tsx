// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/preact';
import { Table, virtualWindow } from './Table.tsx';

const rows = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), name: `행 ${i}` }));
const columns = [{ key: 'name', header: '이름' }];

describe('Table 가상 스크롤', () => {
  it('보이는 범위 계산', () => {
    expect(virtualWindow(2000, 0, 400, 40, 5)).toEqual({ start: 0, end: 15 });
    expect(virtualWindow(2000, 4000, 400, 40, 5)).toEqual({ start: 95, end: 115 });
    expect(virtualWindow(10, 4000, 400, 40, 5)).toEqual({ start: 0, end: 10 });
  });

  it('행 2000개 중 일부만 그리고, 스크롤하면 범위가 바뀐다', () => {
    const { container } = render(
      <Table columns={columns} rows={rows} rowKey={(r) => r.id} maxHeight="400px" virtual />,
    );
    const rendered = () => container.querySelectorAll('tbody tr[data-row]');
    expect(rendered().length).toBeLessThan(60);
    expect(rendered()[0]!.textContent).toBe('행 0');
    const wrap = container.querySelector('.uma-table-wrap')!;
    wrap.scrollTop = 40 * 1000;
    fireEvent.scroll(wrap);
    const first = Number(rendered()[0]!.getAttribute('aria-rowindex')) - 2;
    expect(first).toBeGreaterThan(980);
    expect(rendered()[0]!.textContent).toBe(`행 ${first}`);
    expect(container.querySelector('table')!.getAttribute('aria-rowcount')).toBe('2001');
  });

  it('행이 적으면 전부 그린다', () => {
    const { container } = render(
      <Table columns={columns} rows={rows.slice(0, 20)} rowKey={(r) => r.id} virtual />,
    );
    expect(container.querySelectorAll('tbody tr[data-row]').length).toBe(20);
  });
});
