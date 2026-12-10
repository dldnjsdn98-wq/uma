/**
 * 디자인 시스템 갤러리(개발용). packages/ui/README.md 스크린샷을 여기서 찍는다.
 *   pnpm dev:web → http://localhost:5173/gallery.html  (#dark 를 붙이면 어두운 테마)
 */
import { render, type ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import '@uma/ui/styles.css';
import {
  applyTheme,
  Badge,
  Button,
  Dialog,
  EmptyState,
  HelpIcon,
  Icon,
  IconButton,
  Pagination,
  Picker,
  ProgressBar,
  Segmented,
  Switch,
  Table,
  Tabs,
  toast,
  Toaster,
  Tooltip,
  type ThemeMode,
} from '@uma/ui';
import { ICON_NAMES } from '@uma/schema';
import './gallery.css';

const SWATCHES = [
  'bg',
  'surface',
  'surface-sunken',
  'border',
  'text',
  'text-muted',
  'primary',
  'primary-soft',
  'accent',
  'success',
  'warning',
  'danger',
  'info',
  'type-speed',
  'type-stamina',
  'type-power',
  'type-guts',
  'type-wit',
  'type-friend',
  'type-group',
];

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ComponentChildren;
}) {
  return (
    <section class="g-section" id={id} data-shot={id}>
      <h2 class="g-title">{title}</h2>
      {children}
    </section>
  );
}

const OPTIONS = [
  {
    value: 'special-week',
    label: '스페셜 위크',
    keywords: ['Special Week'],
    description: '스피드',
  },
  {
    value: 'silence-suzuka',
    label: '사일런스 스즈카',
    keywords: ['Silence Suzuka'],
    description: '스피드',
  },
  {
    value: 'tokai-teio',
    label: '토카이 테이오',
    keywords: ['Tokai Teio'],
    description: '스태미나',
  },
  { value: 'maruzensky', label: '마루젠스키', keywords: ['Maruzensky'], description: '파워' },
  { value: 'oguri-cap', label: '오구리 캡', keywords: ['Oguri Cap'], description: '근성' },
];

function Gallery() {
  const [theme, setTheme] = useState<ThemeMode>(location.hash === '#dark' ? 'dark' : 'light');
  const [tab, setTab] = useState('a');
  const [sw, setSw] = useState(true);
  const [page, setPage] = useState(4);
  const [pick, setPick] = useState<string | null>('tokai-teio');
  const [dialog, setDialog] = useState(location.hash.includes('dialog'));
  applyTheme(theme);

  return (
    <main class="g-root">
      <header class="g-head">
        <h1>인자 공방 UI</h1>
        <Segmented<ThemeMode>
          label="테마"
          value={theme}
          onChange={setTheme}
          items={[
            { value: 'light', label: '밝게', icon: 'sun' },
            { value: 'dark', label: '어둡게', icon: 'moon' },
          ]}
        />
      </header>

      <Section id="tokens" title="토큰 · 색">
        <div class="g-swatches">
          {SWATCHES.map((s) => (
            <div key={s} class="g-swatch">
              <span style={{ background: `var(--uma-color-${s})` }} />
              <code>{s}</code>
            </div>
          ))}
        </div>
        <div class="g-type">
          <span style={{ fontSize: 'var(--uma-text-2xl)', fontWeight: 700 }}>제목 2xl 28</span>
          <span style={{ fontSize: 'var(--uma-text-xl)', fontWeight: 700 }}>제목 xl 22</span>
          <span style={{ fontSize: 'var(--uma-text-lg)' }}>본문 lg 18</span>
          <span style={{ fontSize: 'var(--uma-text-md)' }}>본문 md 15 — 기본</span>
          <span style={{ fontSize: 'var(--uma-text-sm)' }}>보조 sm 13</span>
          <span style={{ fontSize: 'var(--uma-text-xs)', color: 'var(--uma-color-text-muted)' }}>
            캡션 xs 12
          </span>
        </div>
      </Section>

      <Section id="icons" title="아이콘">
        <div class="g-icons">
          {ICON_NAMES.map((n) => (
            <span key={n} class="g-icon" title={n}>
              <Icon name={n} />
              <code>{n}</code>
            </span>
          ))}
        </div>
      </Section>

      <Section id="buttons" title="버튼 · 배지 · 스위치">
        <div class="g-row">
          <Button variant="primary" icon="check">
            저장
          </Button>
          <Button>취소</Button>
          <Button variant="ghost" icon="plus">
            추가
          </Button>
          <Button variant="danger" icon="trash">
            삭제
          </Button>
          <Button variant="primary" loading>
            처리 중
          </Button>
          <Button disabled>비활성</Button>
          <IconButton icon="settings" label="설정" />
          <Button size="sm">작게</Button>
        </div>
        <div class="g-row">
          <Badge>기본</Badge>
          <Badge tone="primary">보유</Badge>
          <Badge tone="success">풀돌</Badge>
          <Badge tone="warning">돌파 미입력</Badge>
          <Badge tone="danger">미출시</Badge>
          <Switch label="미출시 포함" checked={sw} onChange={setSw} />
          <Tooltip content="툴팁은 마우스·포커스로 보입니다">
            <Button size="sm">툴팁</Button>
          </Tooltip>
          <span class="g-row">
            도움말 <HelpIcon>긴 설명문 대신 이 아이콘을 씁니다.</HelpIcon>
          </span>
        </div>
      </Section>

      <Section id="tabs" title="탭 · 쪽 넘기기 · 진행률">
        <Tabs
          label="예시 탭"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'a', label: '육성 우마무스메', icon: 'users' },
            { value: 'b', label: '서포트 카드', icon: 'cards' },
            { value: 'c', label: '비활성', disabled: true },
          ]}
        >
          <div class="g-stack">
            <Pagination page={page} pageCount={20} onChange={setPage} />
            <ProgressBar label="인식 중" value={page} max={20} />
            <ProgressBar label="불러오는 중" />
          </div>
        </Tabs>
      </Section>

      <Section id="picker" title="선택기 · 표">
        <div class="g-grid2">
          <Picker
            label="캐릭터"
            options={OPTIONS}
            value={pick}
            onChange={setPick}
            placeholder="이름·초성 검색"
          />
          <Table
            caption="예시"
            columns={[
              { key: 'label', header: '이름', sortValue: (r) => r.label },
              { key: 'description', header: '유형' },
              { key: 'score', header: '점수', numeric: true, sortValue: (r) => r.score },
            ]}
            rows={OPTIONS.map((o, i) => ({ ...o, score: 1000 - i * 87 }))}
            rowKey={(r) => r.value}
            initialSort={{ key: 'score', dir: 'desc' }}
          />
        </div>
      </Section>

      <Section id="feedback" title="빈 상태 · 토스트 · 대화상자">
        <div class="g-grid2">
          <div class="uma-card">
            <EmptyState
              icon="image"
              title="아직 등록한 사진이 없습니다"
              description="Ctrl+V로 붙여 넣을 수 있습니다"
              action={
                <Button variant="primary" icon="upload">
                  사진 추가
                </Button>
              }
            />
          </div>
          <div class="g-stack">
            <div class="g-row">
              <Button onClick={() => toast.show('저장했습니다')}>토스트</Button>
              <Button onClick={() => toast.success('3개 항목을 반영했습니다')}>성공</Button>
              <Button onClick={() => toast.error('파일을 읽지 못했습니다')}>오류</Button>
              <Button onClick={() => setDialog(true)}>대화상자</Button>
            </div>
          </div>
        </div>
      </Section>

      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="백업 불러오기"
        titleExtra={<HelpIcon>지금 데이터는 백업 내용으로 바뀝니다.</HelpIcon>}
        footer={
          <>
            <Button onClick={() => setDialog(false)}>취소</Button>
            <Button variant="primary" onClick={() => setDialog(false)}>
              불러오기
            </Button>
          </>
        }
      >
        <p>보유 목록 · 설정 2개 영역을 불러옵니다.</p>
      </Dialog>
      <Toaster />
    </main>
  );
}

render(<Gallery />, document.getElementById('gallery')!);
