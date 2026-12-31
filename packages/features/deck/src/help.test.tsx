// @vitest-environment jsdom
/** 폰에서도 읽을 수 있는 설명(D63): title이 아니라 글자나 눌러 여는 도움말로 두고, 같은 설명은 한 번만 둔다 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { blockedCards, type CaseCard, type DeckCase, type EventPick } from '@uma/domain/deck';
import { CaseItem } from './cases/CaseItem.tsx';
import { FactorTab } from './FactorTab.tsx';
import { ctxOf, data } from './fixture.test-util.ts';
import { m } from './messages.ts';
import { computeDesign } from './model.ts';
import { MissingSkills } from './SkillLines.tsx';
import { DEFAULT_DECK_STATE } from './store.ts';

afterEach(cleanup);

const ctx = ctxOf(DEFAULT_DECK_STATE);
const design = computeDesign(ctx);

describe('폰에서도 읽는 설명(D63)', () => {
  it('못 얻는 이유는 목록 위에 상태마다 한 번만 둔다', () => {
    const line = (skillId: string, status: 'rental' | 'inherit') =>
      ({ skillId, status, grade: 'core', must: false, guide: false, cards: [] }) as const;
    const targets = [line('1', 'rental'), line('2', 'rental'), line('3', 'inherit')];
    const { container } = render(
      <MissingSkills
        data={data}
        targets={targets}
        required={0}
        onPick={() => {}}
        blockedFor={() => []}
      />,
    );
    expect(screen.getAllByText('보유하지 않은 카드에만 있어요. 대여 칸 후보예요')).toHaveLength(1);
    expect(
      screen.getAllByText('서포트 카드 경로를 찾지 못했어요. 획득 불가로 단정하지는 않아요'),
    ).toHaveLength(1);
    expect(screen.queryByText('자리 부족')).toBeNull();
    expect(container.querySelector('[title]')).toBeNull();
  });

  it('주는 카드가 있지만 못 쓰면 경로 미확인이 아니라 이유와 카드를 보이고, 바꿀 수 있는 이유가 먼저다', () => {
    const line = (skillId: string) =>
      ({
        skillId,
        status: 'inherit',
        grade: 'core',
        must: false,
        guide: false,
        cards: [],
      }) as const;
    const card = (id: string, blocked: CaseCard['blocked'], hintSkills: string[]): CaseCard => ({
      id,
      characterId: null,
      owned: false,
      hintSkills,
      eventSkills: [],
      blocked,
    });
    const cards = [
      card('30001', 'unreleased', ['1', '2']),
      card('30002', 'rarity', ['2']),
      card('30003', undefined, ['3']),
    ];
    render(
      <MissingSkills
        data={data}
        targets={[line('1'), line('2'), line('4')]}
        required={0}
        onPick={() => {}}
        blockedFor={(id) => blockedCards(cards, id)}
      />,
    );
    const lines = within(screen.getByRole('list', { name: '따로 챙길 스킬' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(lines[0]).toMatch(/미출시.*서포트30001/);
    expect(lines[1]).toMatch(/R·SR 제외 중.*서포트30002.*서포트30001.*미출시/);
    expect(lines[2]).toContain('경로 미확인');
    expect(screen.getAllByText('경로 미확인')).toHaveLength(2); // 설명 하나와 스킬 하나
  });

  const pick: EventPick = {
    eventId: 'e',
    eventName: '이벤트',
    step: 1,
    choiceIndex: 0,
    label: '선택',
    kind: 'choice',
    skills: [],
    mayEndChain: true,
  };
  const slot = (cardId: string, over: Partial<DeckCase['slots'][number]['option']> = {}) => ({
    cardId,
    owned: false,
    rental: false,
    alternatives: [],
    option: { skills: ['1'], picks: [], unconfirmed: [], ...over },
  });
  const show = (slots: DeckCase['slots']) =>
    render(
      <CaseItem
        data={data}
        design={design}
        item={{ skills: ['1'], givenUp: [], slots }}
        partial={false}
        open
        onOpenChange={() => {}}
        onApply={() => {}}
      />,
    );
  it('경우: 끊길 수 있음, 선택지 미확인, 적용할 수 없는 이유', () => {
    const both = { picks: [pick], unconfirmed: ['1'] };
    const { container } = show([slot('30001', both), slot('30002', both)]);
    expect(screen.getAllByText(/다음 이벤트가 안 나올 수 있어요/)).toHaveLength(1);
    expect(screen.getAllByText(/어느 선택지인지 자료가 없어요/)).toHaveLength(1);
    expect(screen.getAllByText(/대여는 한 장뿐/)).toHaveLength(1);
    expect(container.querySelector('[title]')).toBeNull();
  });
  it('해당하는 카드가 없으면 설명도 두지 않는다', () => {
    show([slot('30001')]);
    expect(screen.queryByText('끊길 수 있음')).toBeNull();
    expect(screen.queryByText('선택지 미확인')).toBeNull();
  });

  it('공략 기준: 내부 키가 아니라 공략 이름과 기준을 도움말에 적는다', () => {
    const guide = { guideKey: 'cm39/campaign', prioritySource: 'lists' };
    const guides = [{ key: 'cm39/campaign', title: '주자별 공략' }];
    render(
      <FactorTab
        ctx={{ ...ctx, data: { ...data, guides: guides as never } }}
        design={{ ...design, guide: guide as never }}
      />,
    );
    // 폰에서 누르기: 터치 뒤 click만 온다
    const help = screen.getByRole('button', { name: /^목표 핵심 스킬/ });
    const text = document.getElementById(help.getAttribute('aria-describedby')!)!;
    expect(text.hidden).toBe(true);
    fireEvent.pointerDown(help, { pointerType: 'touch' });
    fireEvent.click(help);
    expect(text.hidden).toBe(false);
    expect(text.textContent).toContain('‘주자별 공략’의 필수·추천 순서');
    expect(text.textContent).toContain('나머지는 목표 점수가 높은 스킬');
    expect(document.body.innerHTML).not.toContain('cm39/campaign');
  });
});

describe('추천 1과 다른 점 한 줄', () => {
  it('받침에 맞는 조사를 쓰고, 한글이 아닌 기호는 건너뛴다', () => {
    const { diff } = m.options;
    expect(diff(['어그레시브'], ['등산가'])).toBe(
      '추천 1보다 어그레시브를 더 얻고 등산가는 따로 챙겨요',
    );
    expect(diff(['터다지기', '투쟁심'], [])).toBe('추천 1보다 터다지기, 투쟁심을 더 얻어요');
    expect(diff([], ['중거리 직선○'])).toBe('추천 1과 달리 중거리 직선○은 따로 챙겨요');
  });
  it('많으면 앞의 둘과 나머지 수만 적는다', () => {
    expect(m.options.diff(['가', '나', '다', '라'], [])).toBe(
      '추천 1보다 가, 나 외 2개를 더 얻어요',
    );
  });
});
