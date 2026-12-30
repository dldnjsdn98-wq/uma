// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { Collapsible } from './Collapsible.tsx';
import { ActionRow, LinkList, LinkRow } from './LinkRow.tsx';
import { PageHeader } from './PageHeader.tsx';
import { SlotTray, type TraySlot } from './SlotTray.tsx';
import { StepRail } from './StepRail.tsx';
import { Segmented } from './Tabs.tsx';

afterEach(cleanup);
const names = (role: string) =>
  screen.getAllByRole(role).map((e) => e.getAttribute('aria-label') ?? e.textContent);

describe('SlotTray', () => {
  const slots: (TraySlot | null)[] = [
    { name: '키타산 블랙', image: 'a.webp', note: '스킬 11개' },
    { name: '라이스 샤워', badge: '대여' },
    null,
  ];

  it('grid: 이름과 설명이 글자로 보이고, 그림은 장식이다. 그림이 없거나 빈칸이면 자리만 둔다', () => {
    const { container } = render(<SlotTray label="추천 덱" slots={slots} />);
    expect(screen.getByRole('list', { name: '추천 덱' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((e) => e.textContent?.trim())).toEqual([
      '키타산 블랙 스킬 11개',
      '대여 라이스 샤워',
      '빈칸',
    ]);
    expect([...container.querySelectorAll('img')].map((e) => e.alt)).toEqual(['']);
    expect(container.querySelectorAll('.uma-tray__blank')).toHaveLength(2);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('row: 글자가 없으니 그림이 카드 이름으로 읽힌다', () => {
    render(<SlotTray label="덱" layout="row" slots={slots} />);
    expect(names('img')).toEqual(['키타산 블랙, 스킬 11개', '라이스 샤워, 대여', '빈칸']);
  });

  it('onSelect를 주면 빈칸까지 누를 수 있고 몇 번째인지 알린다', () => {
    const onSelect = vi.fn();
    render(<SlotTray label="덱" slots={slots} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: '3번 빈칸' }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});

describe('StepRail', () => {
  it('단계마다 상태를 글자로도 읽고, 지금 할 차례를 알린다', () => {
    render(
      <StepRail
        label="준비 단계"
        steps={[
          { label: '목표', state: 'done' },
          { label: '본육성 덱', state: 'now' },
          { label: '인자', state: 'todo' },
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map((e) => e.textContent)).toEqual([
      '목표, 마침',
      '본육성 덱, 지금 할 차례',
      '인자, 아직',
    ]);
    expect(items.map((e) => e.getAttribute('aria-current'))).toEqual([null, 'step', null]);
  });
});

describe('행', () => {
  it('이름·설명·값을 순서대로 읽는다', () => {
    const onClick = vi.fn();
    render(
      <LinkList label="목록" plain>
        <LinkRow href="#/future" description="진행 중" meta="오늘까지" metaTone="accent">
          레전드 레이스
        </LinkRow>
        <ActionRow meta="2개" onClick={onClick}>
          훈련 비교
        </ActionRow>
        <ActionRow selected onClick={onClick}>
          연 행
        </ActionRow>
      </LinkList>,
    );
    expect(screen.getByRole('link').textContent).toBe('레전드 레이스 진행 중 오늘까지');
    const row = screen.getByRole('button', { name: '훈련 비교 2개' });
    expect(row.hasAttribute('aria-expanded')).toBe(false);
    expect(row.hasAttribute('aria-pressed')).toBe(false);
    expect(screen.getByRole('button', { name: '연 행' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Collapsible 행', () => {
  it('이름과 값을 읽고 펼침 상태를 알리며, 행의 모양은 LinkRow와 같은 클래스에서 나온다', () => {
    const onOpenChange = vi.fn();
    render(
      <Collapsible look="row" title="훈련 비교" value="2개" onOpenChange={onOpenChange}>
        스피드 +44
      </Collapsible>,
    );
    const row = screen.getByRole('button', { name: '훈련 비교 2개' });
    expect(row.className).toBe('uma-row uma-row--action');
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('스피드 +44')).toBeNull();
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('스피드 +44')).toBeTruthy();
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('look을 주지 않으면 전과 같은 접이식이다', () => {
    const { container } = render(<Collapsible title="고급">내용</Collapsible>);
    expect(container.firstElementChild!.className).toBe('uma-collapsible');
    expect(screen.getByRole('button').className).toBe('uma-collapsible__trigger');
  });
});

describe('PageHeader 문장 제목', () => {
  it('제목은 h1 하나이고, 이름 제목에는 문장 제목의 모양이 붙지 않는다', () => {
    const { container, rerender } = render(<PageHeader title="보유" size="sm" />);
    expect(container.querySelector('.uma-page-header')!.className).toBe('uma-page-header');
    rerender(<PageHeader kind="sentence" size="sm" title="이어 갈까요?" note="선행" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('이어 갈까요?');
    expect(container.querySelector('.uma-page-header--sentence.uma-page-header--sm')).toBeTruthy();
    expect(screen.getByText('선행')).toBeTruthy();
  });
});

describe('Segmented 둘째 줄', () => {
  it('이름과 수를 함께 읽는다', () => {
    render(
      <Segmented
        block
        label="추천"
        value="1"
        onChange={() => {}}
        items={[
          { value: '1', label: '추천 1', detail: '17개' },
          { value: '2', label: '추천 2' },
        ]}
      />,
    );
    expect(names('radio')).toEqual(['추천 1 17개', '추천 2']);
  });
});
