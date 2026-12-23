// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import type { Command } from '@uma/schema';
import { niceTicks } from './Chart.tsx';
import { Chip } from './Chip.tsx';
import { Collapsible } from './Collapsible.tsx';
import { CommandPalette, filterCommands } from './CommandPalette.tsx';
import { CourseRail } from './CourseRail.tsx';
import { Dialog } from './Dialog.tsx';
import { Drawer } from './Drawer.tsx';
import { SearchInput } from './Form.tsx';
import { ImageCard, LimitBreakMarks } from './ImageCard.tsx';
import { openLayerCount } from './layers.ts';
import { PedigreeLines } from './PedigreeLines.tsx';
import { Popover } from './Popover.tsx';

afterEach(cleanup);
const esc = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

describe('Drawer', () => {
  it('열면 안으로 포커스, ESC로 닫고 포커스 복귀, 포커스를 가두지 않는다', () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>상세</button>
          <button>목록 다른 항목</button>
          <Drawer open={open} onClose={() => setOpen(false)} title="스페셜 위크">
            <button>편집</button>
          </Drawer>
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByText('상세');
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement?.textContent).toBe('편집');
    // 비모달: 바깥으로 포커스를 옮겨도 되돌리지 않는다
    screen.getByText('목록 다른 항목').focus();
    expect(document.activeElement?.textContent).toBe('목록 다른 항목');
    screen.getByText('편집').focus();
    esc();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('docked: 열린 동안 html에 표시를 달아 본문 폭을 줄인다', () => {
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <Drawer open={open} onClose={() => setOpen(false)} title="상세" docked>
          <button>편집</button>
        </Drawer>
      );
    }
    render(<Host />);
    expect(document.documentElement.hasAttribute('data-drawer-docked')).toBe(true);
    expect(screen.getByRole('dialog').classList.contains('uma-drawer--docked')).toBe(true);
    esc();
    expect(document.documentElement.hasAttribute('data-drawer-docked')).toBe(false);
  });

  it('드로어 위 확인 대화상자: ESC는 대화상자만 닫는다', () => {
    function Host() {
      const [confirm, setConfirm] = useState(false);
      const [drawer, setDrawer] = useState(true);
      return (
        <Drawer open={drawer} onClose={() => setDrawer(false)} title="상세">
          <button onClick={() => setConfirm(true)}>삭제</button>
          <Dialog open={confirm} onClose={() => setConfirm(false)} title="삭제할까요?">
            <button>확인</button>
          </Dialog>
        </Drawer>
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByText('삭제'));
    expect(openLayerCount()).toBe(2);
    esc();
    expect(screen.getByRole('dialog', { name: '상세' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '삭제할까요?' })).toBeNull();
  });
});

describe('Popover', () => {
  it('버튼으로 열고 ESC·바깥 누르기로 닫는다', () => {
    render(
      <div>
        <Popover trigger={<button>보기</button>} label="보기 설정">
          <button>조밀</button>
        </Popover>
        <span>바깥</span>
      </div>,
    );
    const trigger = screen.getByText('보기');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    esc();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByText('바깥'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('CommandPalette', () => {
  const ran: string[] = [];
  const cmds: Command[] = [
    { id: 'go-home', title: '홈', group: '이동', icon: 'home', run: () => void ran.push('home') },
    {
      id: 'go-collection',
      title: '보유',
      group: '이동',
      keywords: ['collection'],
      run: () => void ran.push('col'),
    },
    { id: 'theme', title: '어두운 테마', group: '설정', run: () => void ran.push('dark') },
  ];
  const source = (q: string) => filterCommands(cmds, q);

  it('검색해 Enter로 실행하고 닫는다', async () => {
    const onClose = vi.fn();
    render(<CommandPalette open onClose={onClose} sources={[source]} />);
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
    fireEvent.input(input, { target: { value: 'ㅂㅇ' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(ran).toContain('col');
    expect(onClose).toHaveBeenCalled();
  });

  it('↓로 옮겨 실행, 그룹 이름을 보인다', async () => {
    render(<CommandPalette open onClose={() => {}} sources={[source]} />);
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
    expect(screen.getByText('설정')).toBeTruthy();
    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(ran).toContain('dark');
  });

  it('결과가 없으면 한 줄 안내, 소스 오류는 무시', async () => {
    render(
      <CommandPalette
        open
        onClose={() => {}}
        sources={[source, () => Promise.reject(new Error('x'))]}
      />,
    );
    fireEvent.input(screen.getByRole('combobox'), { target: { value: '없는것' } });
    await waitFor(() => expect(screen.getByText('결과가 없어요')).toBeTruthy());
  });
});

describe('작은 컴포넌트', () => {
  it('Chip: aria-label은 누르는 칩의 이름이 되고 표시용에는 붙지 않는다', () => {
    render(
      <>
        <Chip icon="close" aria-label="단거리 빼기" onClick={() => {}}>
          단거리
        </Chip>
        <Chip aria-label="마일 빼기">마일</Chip>
      </>,
    );
    expect(screen.getByRole('button', { name: '단거리 빼기' }).textContent).toBe('단거리');
    expect(screen.queryByLabelText('마일 빼기')).toBeNull();
  });

  it('Chip: 누르면 aria-pressed, 표시용은 버튼이 아님', () => {
    const onClick = vi.fn();
    render(
      <>
        <Chip selected onClick={onClick}>
          보유
        </Chip>
        <Chip factor="blue">스피드 3</Chip>
      </>,
    );
    const btn = screen.getByRole('button', { name: '보유' });
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '스피드 3' })).toBeNull();
  });

  it('Collapsible: 기본 닫힘, 누르면 열림', () => {
    render(<Collapsible title="고급">가중치</Collapsible>);
    const t = screen.getByRole('button', { name: '고급' });
    expect(t.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('가중치')).toBeNull();
    fireEvent.click(t);
    expect(screen.getByText('가중치')).toBeTruthy();
  });

  it('SearchInput: ESC로 지운다', () => {
    function Host() {
      const [v, setV] = useState('스페');
      return <SearchInput label="검색" value={v} onChange={setV} />;
    }
    render(<Host />);
    const input = screen.getByRole('searchbox', { name: '검색' }) as HTMLInputElement;
    act(() => {
      fireEvent.keyDown(input, { key: 'Escape' });
    });
    expect(input.value).toBe('');
  });

  it('LimitBreakMarks: 마름모 수와 이름', () => {
    render(
      <>
        <LimitBreakMarks value={3} />
        <LimitBreakMarks value={null} />
      </>,
    );
    expect(
      screen.getByRole('img', { name: '3돌파' }).querySelectorAll('.uma-lb__d--on'),
    ).toHaveLength(3);
    // 미입력은 빈 마름모(0돌처럼 보임) 대신 "?"
    const unknown = screen.getByRole('img', { name: '돌파 미입력' });
    expect(unknown.querySelectorAll('.uma-lb__d')).toHaveLength(0);
    expect(unknown.textContent).toBe('?');
  });

  it('CourseRail: 200m 눈금과 표지', () => {
    render(
      <CourseRail
        label="한신 2200m"
        length={2200}
        format={(v) => `${v}m`}
        markers={[{ at: 1467, label: '종반', tone: 'accent' }]}
        segments={[{ from: 0, to: 400, kind: 'straight', label: '직선' }]}
      />,
    );
    const svg = screen.getByRole('img', { name: '한신 2200m' });
    expect(svg.querySelectorAll('.uma-rail__post')).toHaveLength(12);
    expect(svg.textContent).toContain('2200m');
    expect(svg.textContent).toContain('종반');
  });

  it('PedigreeLines: 세대를 중첩해 그린다', () => {
    render(
      <PedigreeLines
        label="가계도"
        root={{
          id: 'c',
          content: '주인공',
          parents: [
            {
              id: 'p1',
              content: '부모1',
              parents: [
                { id: 'g1', content: '조부모1' },
                { id: 'g2', content: '조부모2' },
              ],
            },
            { id: 'p2', content: '부모2' },
          ],
        }}
      />,
    );
    const root = screen.getByRole('group', { name: '가계도' });
    expect(root.querySelectorAll('.uma-pedigree__parent')).toHaveLength(4);
    expect(root.textContent).toContain('조부모2');
  });

  it('niceTicks: 보기 좋은 눈금', () => {
    expect(niceTicks(0, 1000)).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(0, 37)).toEqual([0, 10, 20, 30, 40]);
  });
});

describe('CommandPalette 입력 직후 Enter', () => {
  it('이전 결과가 아니라 새 질의 결과의 첫 항목을 실행한다', async () => {
    const ran: string[] = [];
    const cmds: Command[] = [
      { id: 'a', title: '샘플 기능', run: () => void ran.push('a') },
      { id: 'b', title: '설정', run: () => void ran.push('b') },
    ];
    render(<CommandPalette open onClose={() => {}} sources={[(q) => filterCommands(cmds, q)]} />);
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2));
    fireEvent.input(input, { target: { value: 'ㅅㅈ' } });
    fireEvent.keyDown(input, { key: 'Enter' }); // 디바운스 전에 Enter
    await waitFor(() => expect(ran).toEqual(['b']));
  });
});

describe('ImageCard 이미지 실패', () => {
  it('이미지를 못 불러오면 빈칸 대신 이름 첫 글자를 보인다', () => {
    const { container } = render(<ImageCard src="assets/missing.webp" alt="애스턴 마짱" />);
    const img = container.querySelector('img')!;
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    const ph = container.querySelector('.uma-image-card__placeholder')!;
    expect(ph.textContent).toBe('애');
    expect(ph.getAttribute('aria-label')).toBe('애스턴 마짱');
  });

  it('불러오는 동안은 밑에 첫 글자를 깔고, 다 불러오면 지운다', () => {
    const { container } = render(<ImageCard src="assets/a.webp" alt="크로노 제네시스" />);
    const under = () => container.querySelector('.uma-image-card__placeholder--under');
    expect(under()?.textContent).toBe('크');
    fireEvent.load(container.querySelector('img')!);
    expect(under()).toBeNull();
  });
});

describe('CourseRail 깃발 글자 겹침', () => {
  it('겹치면 강조 표지 글자를 먼저 두고 나머지는 숨긴다', async () => {
    const { visibleMarkerLabels } = await import('./CourseRail.tsx');
    const shown = visibleMarkerLabels([
      { x: 100, label: '합창단', accent: false },
      { x: 120, label: '케이엔', accent: false },
      { x: 130, label: '목표', accent: true },
      { x: 400, label: '할로윈', accent: false },
    ]);
    // 강조 표지(2)도 자기 글자 자리에 다른 깃발이 없을 때만: 여기서는 0·1 깃발이 왼쪽이라 보인다
    expect([...shown].sort()).toEqual([2, 3]);
    // 글자 자리에 다른 깃발이 서 있으면 숨긴다(깃발이 글자를 덮지 않게)
    expect([
      ...visibleMarkerLabels([
        { x: 100, label: '픽업 A', accent: false },
        { x: 130, label: '픽업', accent: false },
      ]),
    ]).toEqual([1]);
    // 같은 자리 깃발이어도 강조 표지 글자는 보인다
    expect([
      ...visibleMarkerLabels([
        { x: 300, label: '목표', accent: true },
        { x: 300, label: '픽업 B', accent: false },
      ]),
    ]).toEqual([0]);
  });
});

describe('CourseRail 눈금 글자 겹침(D118)', () => {
  /** 폭 W인 레일의 눈금 글자와 자리. 글자 폭은 실제 화면에서 잰 값(숫자 6.7px, m 9.6px)보다 조금 넉넉히 */
  const labelsAt = (length: number, W: number, endTick = false) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: W } as DOMRect);
    const { container, unmount } = render(
      <CourseRail label="코스" length={length} endTick={endTick} format={(v) => `${v}m`} />,
    );
    const labels = [...container.querySelectorAll('.uma-rail__tick-label')].map((t) => {
      const half = ((t.textContent!.length - 1) * 7 + 10) / 2;
      const x = Number(t.getAttribute('x'));
      return { text: t.textContent!, left: x - half, right: x + half };
    });
    unmount();
    vi.restoreAllMocks();
    return labels;
  };

  it('끝 글자와 겹치는 이웃 글자를 뺀다(교토 2000m, 서랍 폭)', () => {
    expect(labelsAt(2000, 370).map((l) => l.text)).toEqual(['0m', '600m', '1200m', '2000m']);
  });

  it('자리가 넉넉하면 모두 보인다', () => {
    expect(labelsAt(2000, 1136)).toHaveLength(11);
  });

  it('endTick이면 눈금 간격과 맞지 않는 끝에도 눈금과 글자를 넣는다(D120)', () => {
    expect(labelsAt(2500, 370, true).map((l) => l.text)).toEqual([
      '0m',
      '600m',
      '1200m',
      '1800m',
      '2500m',
    ]);
    // 넓어도 바로 옆 2400m와 겹치면 결승을 남긴다
    expect(labelsAt(2500, 900, true).map((l) => l.text)).not.toContain('2400m');
    // 턴·날짜 그림(기본)은 그대로 간격에 맞는 눈금만
    expect(labelsAt(2500, 1136).at(-1)?.text).toBe('2400m');
  });

  it('어느 거리와 폭에서도 겹치지 않고 끝 글자가 남는다', () => {
    for (let length = 1000; length <= 3600; length += 50)
      for (let W = 80; W <= 1200; W += 20) {
        const labels = labelsAt(length, W, true);
        const at = `${length}m, ${W}px: ${labels.map((l) => l.text).join(' ')}`;
        expect(labels.at(-1)?.text, at).toBe(`${length}m`);
        labels.slice(1).forEach((l, i) => expect(l.left, at).toBeGreaterThan(labels[i]!.right));
      }
  });
});

describe('CourseRail 구간 글자', () => {
  it('칸이 좁으면 짧은 글자, 더 좁으면 글자 없이 이름만 남긴다', () => {
    const { container } = render(
      <CourseRail
        label="코스"
        length={1000}
        segments={[
          { from: 0, to: 500, label: '3~4코너' },
          { from: 500, to: 530, label: '3~4코너' },
          { from: 530, to: 560, label: '직선', short: '직' },
          { from: 560, to: 590, label: '직선' },
          { from: 590, to: 600, label: '1코너' },
        ]}
      />,
    );
    const texts = [...container.querySelectorAll('g')]
      .filter((g) => g.querySelector('.uma-rail__seg'))
      .map((g) => g.querySelector('.uma-rail__seg-label')?.textContent ?? null);
    expect(texts).toEqual(['3~4코너', '3~4', '직', null, null]);
    expect(container.querySelectorAll('title')).toHaveLength(5);
  });
});
