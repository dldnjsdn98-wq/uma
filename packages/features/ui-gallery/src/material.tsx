import { useSignal } from '@preact/signals';
import {
  ActionBar,
  Button,
  IconButton,
  PageHeader,
  Panel,
  ProgressBar,
  Segmented,
  SlotTray,
  TypeMark,
  type SlotType,
  type TraySlot,
} from '@uma/ui';
import { Section } from './Section.tsx';

const DECK: TraySlot[] = (['speed', 'speed', 'speed', 'wit', 'wit', 'friend'] as const).map(
  (type) => ({ type }),
);
const ALL_TYPES: SlotType[] = ['speed', 'stamina', 'power', 'guts', 'wit', 'friend', 'group'];

/** 버블 창: 떠 있는 것은 유리. 뒤에는 가장 밝은 곳과 어두운 곳이 함께 있는 자리를 둔다 */
function GlassWindow() {
  return (
    <div class="g-scene">
      <Panel material="glass">
        <PageHeader
          kind="sentence"
          size="glass"
          title={'본육성 덱으로\n이어 갈까요?'}
          actions={<IconButton icon="close" label="닫기" variant="secondary" round />}
        />
        <div class="g-stack g-stack--tight">
          <SlotTray label="본육성 덱" slots={DECK} />
          <p class="uma-muted">무인도, 시니어 4월 전반부터 안내해요</p>
          <Button variant="primary" size="lg" block>
            이 덱으로 이어 가기
          </Button>
          <Button size="lg" block>
            다른 덱 고르기
          </Button>
        </div>
      </Panel>
    </div>
  );
}

/** 본문 화면: 문장 제목, 세그먼트, 패널 하나, 주요 버튼 하나 */
function PageSample() {
  const plan = useSignal('best');
  const slot = useSignal<number | null>(3);
  return (
    <div class="g-stack g-stack--tight">
      <div>
        <PageHeader kind="sentence" title="원하는 스킬 14개 중 12개를 챙길 수 있어요" />
        <Segmented
          block
          label="덱 고르기"
          value={plan.value}
          onChange={(v) => (plan.value = v)}
          items={[
            { value: 'best', label: '추천' },
            { value: 'power', label: '파워 섞기' },
            { value: 'wit', label: '지능 줄이기' },
          ]}
        />
      </div>
      <SlotTray
        label="고르는 덱"
        slots={[...DECK.slice(0, 5), null]}
        selected={slot.value}
        onSelect={(i) => (slot.value = i)}
      />
      <Panel>
        <div class="g-stack g-stack--tight">
          <ProgressBar label="78턴 가운데 55턴" value={55} max={78} valueText="23턴 남았어요" />
          <Button variant="primary" size="lg" block>
            게임 화면 연결하기
          </Button>
        </div>
      </Panel>
    </div>
  );
}

/** 재질: 유리(떠 있는 것), 입체(누르는 것), 홈(파인 자리), 평면(나머지) */
export function MaterialSection() {
  const bar = useSignal(false);
  return (
    <Section id="material" title="재질">
      <div class="g-grid">
        <GlassWindow />
        <PageSample />
      </div>
      <div class="g-row">
        {ALL_TYPES.map((t) => (
          <TypeMark key={t} type={t} size={48} />
        ))}
        <TypeMark type="speed" size={72} />
      </div>
      <div class="g-row">
        <Button variant="primary" size="lg" loading>
          덱을 고르고 있어요
        </Button>
        <Button variant="primary" size="lg" disabled>
          이 덱으로 정하기
        </Button>
        <Button variant="danger" size="lg">
          기록 지우기
        </Button>
        <Button onClick={() => (bar.value = !bar.value)}>아래 버튼 띠</Button>
      </div>
      {bar.value && (
        <ActionBar note="선입, 원하는 스킬 12개">
          <Button variant="primary" size="lg" block onClick={() => (bar.value = false)}>
            이 덱으로 정하기
          </Button>
        </ActionBar>
      )}
    </Section>
  );
}
