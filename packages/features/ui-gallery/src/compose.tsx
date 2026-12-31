import { useSignal } from '@preact/signals';
import { assetUrl } from '@uma/assets';
import {
  ActionRow,
  Button,
  Collapsible,
  LinkList,
  LinkRow,
  PageHeader,
  Segmented,
  SlotTray,
  StepRail,
  type TraySlot,
} from '@uma/ui';
import { ASSET_BASE } from '@uma/runtime';
import { Section } from './Section.tsx';

const card = (id: number, name: string, note: string, badge?: string): TraySlot => ({
  name,
  note,
  badge,
  image: assetUrl('supports', id, 112, ASSET_BASE),
});
const DECK: (TraySlot | null)[] = [
  card(30321, '두라멘테', '스킬 11개'),
  card(30028, '키타산 블랙', '스킬 5개'),
  card(30016, '슈퍼 크릭', '스킬 4개'),
  card(30002, '사일런스 스즈카', '스킬 7개'),
  { name: '출시 전 카드', note: '그림 없음' },
  card(30010, '파인 모션', '스킬 9개', '대여'),
];

/** 홈의 짜임: 문장 제목 → 준비 단계 → 주요 버튼 → 행 */
function HomeSample() {
  return (
    <div class="g-stack">
      <PageHeader
        kind="sentence"
        title={'1월 챔미까지 12일,\n본육성 덱을 짤 차례예요'}
        note="교토 잔디 2000m, 선행"
      />
      <StepRail
        label="준비 단계"
        steps={[
          { label: '목표', state: 'done' },
          { label: '본육성 덱', state: 'now' },
          { label: '인자작 덱', state: 'todo' },
          { label: '인자', state: 'todo' },
        ]}
      />
      <Button variant="primary" size="lg" block>
        본육성 덱 짜기
      </Button>
      <LinkList label="다가오는 일정" plain>
        <LinkRow href="#/collection" description="가진 카드로만 추천해 드려요">
          보유 등록하기
        </LinkRow>
        <LinkRow href="#/future" description="진행 중" meta="오늘까지" metaTone="accent">
          제45회 레전드 레이스
        </LinkRow>
        <LinkRow href="#/future" description="예상 날짜" meta="1월 11일">
          챔피언스 미팅 CLASSIC
        </LinkRow>
      </LinkList>
    </div>
  );
}

/** 덱의 짜임: 결과 제목 → 추천 바꿔 보기 → 카드 6장 → 주요 버튼 → 행 */
function DeckSample() {
  const plan = useSignal('1');
  return (
    <div class="g-stack">
      <PageHeader kind="sentence" title="핵심 스킬 40개 중 17개를 챙길 수 있어요" />
      <Segmented
        block
        label="추천 덱"
        value={plan.value}
        onChange={(v) => (plan.value = v)}
        items={[
          { value: '1', label: '추천 1', detail: '17개' },
          { value: '2', label: '추천 2', detail: '15개' },
          { value: '3', label: '추천 3', detail: '16개' },
          { value: '4', label: '추천 4', detail: '17개' },
        ]}
      />
      <SlotTray label="추천 1" slots={DECK} />
      <Button variant="primary" size="lg" block>
        이 덱 쓰기
      </Button>
      <LinkList label="덱 더 보기" plain>
        <LinkRow href="#/deck" meta="23개">
          따로 챙길 스킬
        </LinkRow>
      </LinkList>
    </div>
  );
}

/** 버블의 짜임: 작은 문장 제목 → 카드 한 줄 → 두 버튼 → 펼치는 행 */
function BubbleSample() {
  const picked = useSignal<number | null>(null);
  return (
    <div class="g-stack">
      <PageHeader kind="sentence" size="sm" title={'본육성 덱으로\n이어 갈까요?'} />
      <SlotTray label="본육성 덱" layout="row" slots={DECK} />
      <div class="g-stack g-stack--tight">
        <Button variant="primary" size="lg" block>
          이 덱으로 이어 가기
        </Button>
        <Button size="lg" block>
          다른 덱 고르기
        </Button>
      </div>
      <div>
        <p>
          <span class="uma-caption uma-muted">스피드</span> <span class="uma-body">297</span>{' '}
          <strong class="uma-ok">+44</strong>
        </p>
        <h2 class="uma-heading">레이스도 괜찮아요</h2>
        <Collapsible look="row" title="눌러 본 훈련 비교" value="2개" plain defaultOpen>
          스피드 +44, 파워 +5
        </Collapsible>
        <Collapsible look="row" title="살 수 있는 스킬" value="2개">
          직선 가속
        </Collapsible>
        <LinkList label="더 보기" plain>
          <ActionRow meta="5개" onClick={() => (picked.value = null)}>
            더 받을 힌트
          </ActionRow>
        </LinkList>
      </div>
      <SlotTray
        label="덱 고치기"
        slots={[...DECK.slice(0, 2), null]}
        onSelect={(i) => (picked.value = i)}
      />
    </div>
  );
}

/** 화면의 짜임(docs/05 4장, T30): 제목과 버튼 하나, 나머지는 행 */
export function ComposeSection() {
  return (
    <Section id="compose" title="화면의 짜임">
      <div class="g-grid">
        <HomeSample />
        <DeckSample />
        <BubbleSample />
      </div>
    </Section>
  );
}
