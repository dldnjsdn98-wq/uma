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
    // 그리지 않은 행만큼 위아래를 채워 스크롤 길이가 그대로다(행 높이 기본 40px)
    const spacers = [...container.querySelectorAll<HTMLElement>('.uma-table__spacer')];
    expect(spacers.map((s) => parseInt(s.style.height, 10))).toEqual([
      first * 40,
      (2000 - first - rendered().length) * 40,
    ]);
  });

  it('행이 적으면 전부 그린다', () => {
    const { container } = render(
      <Table columns={columns} rows={rows.slice(0, 20)} rowKey={(r) => r.id} virtual />,
    );
    expect(container.querySelectorAll('tbody tr[data-row]').length).toBe(20);
  });
});

describe('Table 정렬', () => {
  const data = [
    { id: 'a', name: '나', pt: 20 },
    { id: 'b', name: '가', pt: 30 },
    { id: 'c', name: '다', pt: 10 },
  ];
  const cols = [
    { key: 'name', header: '이름', sortValue: (r: (typeof data)[number]) => r.name },
    { key: 'pt', header: 'Pt', numeric: true, sortValue: (r: (typeof data)[number]) => r.pt },
    { key: 'id', header: '번호' },
  ];
  it('머리글을 누르면 오름차순, 다시 누르면 내림차순, 다른 열은 오름차순부터', () => {
    const { container, getByRole } = render(
      <Table
        columns={cols}
        rows={data}
        rowKey={(r) => r.id}
        initialSort={{ key: 'pt', dir: 'desc' }}
      />,
    );
    const order = () =>
      [...container.querySelectorAll('tbody tr')].map((tr) => tr.lastElementChild!.textContent);
    const states = () =>
      [...container.querySelectorAll('th')].map((th) => th.getAttribute('aria-sort'));
    expect(order()).toEqual(['b', 'a', 'c']);
    expect(states()).toEqual([null, 'descending', null]);
    fireEvent.click(getByRole('button', { name: 'Pt' }));
    expect(order()).toEqual(['c', 'a', 'b']);
    fireEvent.click(getByRole('button', { name: '이름' }));
    expect(order()).toEqual(['b', 'a', 'c']);
    expect(states()).toEqual(['ascending', null, null]);
    fireEvent.click(getByRole('button', { name: '이름' }));
    expect(order()).toEqual(['c', 'a', 'b']);
    expect(container.querySelectorAll('th button')).toHaveLength(2);
  });
});

describe('Table 좁은 화면 열', () => {
  type Row = { id: string; name: string; zone: string; grade: string; pt: number };
  const data: Row[] = [{ id: '1', name: '코너 회복○', zone: '중반', grade: 'A', pt: 180 }];
  const cols = [
    { key: 'name', header: '이름' },
    { key: 'zone', header: '발동 구간', phone: { under: 'name', label: true } as const },
    { key: 'grade', header: '등급', phone: 'hide' as const },
    { key: 'pt', header: 'Pt', numeric: true, narrow: 'hide' as const },
  ];

  it('숨길 열에 클래스를 달고, 접는 열은 대상 셀 아래 둘째 줄(머리글 포함)로도 그린다', () => {
    const { container } = render(<Table columns={cols} rows={data} rowKey={(r) => r.id} />);
    const ths = [...container.querySelectorAll('th')];
    expect(ths.map((t) => t.className)).toEqual([
      '',
      'uma-table__col--phone-hide',
      'uma-table__col--phone-hide',
      'uma-table__num uma-table__col--narrow-hide',
    ]);
    const tds = [...container.querySelectorAll('tbody td')];
    expect(tds[1]!.className).toBe('uma-table__col--phone-hide');
    const stack = tds[0]!.querySelector('.uma-table__stack')!;
    expect(stack.textContent).toBe('발동 구간중반');
    expect(stack.querySelector('.uma-table__stack-label')!.textContent).toBe('발동 구간');
    // 접히지 않는 열(hide)은 둘째 줄을 만들지 않는다
    expect(tds[0]!.querySelectorAll('.uma-table__stack')).toHaveLength(1);
  });
});
