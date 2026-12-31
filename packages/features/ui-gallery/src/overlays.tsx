import { useSignal, type Signal } from '@preact/signals';
import {
  Badge,
  Button,
  Collapsible,
  CourseRail,
  Dialog,
  Drawer,
  StepDialog,
  EmptyState,
  HelpIcon,
  Kbd,
  Panel,
  Skeleton,
  Stat,
  StatRow,
  toast,
} from '@uma/ui';
import { SKILLS } from './data.tsx';
import { Section } from './Section.tsx';

/** 떠 있는 층을 여닫는 상태(여는 버튼과 층이 다른 곳에 있어 함께 쓴다) */
export interface OverlayState {
  dialog: Signal<boolean>;
  steps: Signal<boolean>;
  drawer: Signal<boolean>;
  drawerDocked: Signal<boolean>;
}

export function useOverlayState(): OverlayState {
  const dialog = useSignal(false);
  const steps = useSignal(false);
  const drawer = useSignal(false);
  const drawerDocked = useSignal(false);
  return { dialog, steps, drawer, drawerDocked };
}

/** 빈 상태, 불러오기, 알림과 떠 있는 층 열기 */
export function FeedbackSection({ open }: { open: OverlayState }) {
  return (
    <Section id="feedback" title="빈 상태, 불러오기, 알림">
      <Panel>
        <EmptyState
          icon="users"
          title="보유한 말이 없어요"
          action={<Button icon="import">가져오기</Button>}
        />
      </Panel>
      <div class="g-skeleton" aria-busy="true">
        <Skeleton width={48} height={48} radius="md" />
        <Skeleton lines={2} />
      </div>
      <div class="g-row">
        <Button onClick={() => toast.success('12종을 반영했어요')}>토스트</Button>
        <Button
          onClick={() => toast.error('이 파일은 읽을 수 없어요. 인자 공방 ZIP 백업을 골라 주세요')}
        >
          오류
        </Button>
        <Button onClick={() => (open.dialog.value = true)}>확인 대화상자</Button>
        <Button onClick={() => (open.steps.value = true)}>단계형 대화상자</Button>
        <Button
          onClick={() => {
            open.drawerDocked.value = false;
            open.drawer.value = true;
          }}
        >
          상세 드로어
        </Button>
        <Button
          onClick={() => {
            open.drawerDocked.value = true;
            open.drawer.value = true;
          }}
        >
          옆 패널 드로어(docked)
        </Button>
        <span class="g-hint">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd> 명령 팔레트
        </span>
      </div>
    </Section>
  );
}

/** 단계형 대화상자, 확인 대화상자, 상세 드로어 */
export function Overlays({
  open,
  selectedRow,
}: {
  open: OverlayState;
  selectedRow: Signal<string | null>;
}) {
  return (
    <>
      <StepDialog
        open={open.steps.value}
        onClose={() => (open.steps.value = false)}
        steps={[
          {
            icon: 'users',
            title: '보유부터 등록해요',
            body: '단계마다 아이콘, 한 줄 제목, 한두 줄 본문을 둬요.',
          },
          { icon: 'target', title: '목표를 정해요', body: '방향키로 옮기고 Esc로 건너뛰어요.' },
        ]}
      />
      <Dialog
        open={open.dialog.value}
        onClose={() => (open.dialog.value = false)}
        title="개체를 삭제할까요?"
        footer={
          <>
            <Button onClick={() => (open.dialog.value = false)}>닫기</Button>
            <Button variant="danger" onClick={() => (open.dialog.value = false)}>
              삭제
            </Button>
          </>
        }
      >
        사진 3장도 함께 지워져요.
      </Dialog>
      <Drawer
        open={open.drawer.value}
        docked={open.drawerDocked.value}
        onClose={() => (open.drawer.value = false)}
        title={SKILLS.find((s) => s.id === selectedRow.value)?.name ?? '상세'}
        titleExtra={<Badge tone="accent">권장</Badge>}
        footer={
          <Button variant="primary" onClick={() => (open.drawer.value = false)}>
            구입 후보에 추가
          </Button>
        }
      >
        <div class="g-stack">
          <StatRow>
            <Stat label="Pt" value="160" />
            <Stat label="점수" value="81" accent />
          </StatRow>
          <CourseRail
            label="발동 구간 1850~2050m"
            length={2200}
            format={(v) => `${v}`}
            ranges={[{ from: 1850, to: 2050 }]}
          />
          <Collapsible title="계산 근거">
            <span class="g-hint">
              종반 직선에서 발동 <HelpIcon>발동 조건 원문은 여기에</HelpIcon>
            </span>
          </Collapsible>
        </div>
      </Drawer>
    </>
  );
}
