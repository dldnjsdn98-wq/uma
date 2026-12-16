import { useSignal } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { ICON_NAMES, type FeaturePageProps } from '@uma/schema';
import {
  applyColorMode,
  Badge,
  Button,
  Chart,
  Checkbox,
  Chip,
  ChipGroup,
  Collapsible,
  CourseRail,
  Dialog,
  Drawer,
  StepDialog,
  EmptyState,
  Field,
  HelpIcon,
  Icon,
  IconButton,
  ImageCard,
  Input,
  Kbd,
  Notice,
  PageHeader,
  Pagination,
  Panel,
  PedigreeLines,
  Picker,
  Popover,
  ProgressBar,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Stat,
  StatRow,
  Switch,
  Table,
  Tabs,
  ThemeProvider,
  toast,
  Tooltip,
  type Density,
} from '@uma/ui';
import './gallery.css';

/** 의미 토큰 이름(코드에서 쓰는 이름) + 지금 테마의 원시 이름 */
const COLORS: [string, string, string][] = [
  ['bg', '바탕 (Paper)', '--uma-bg'],
  ['surface', '면 (Surface)', '--uma-surface'],
  ['text / primary', '글자, 주요 버튼 (Ink)', '--uma-text'],
  ['line', '선 (Rail)', '--uma-line'],
  ['text-muted', '흐림 (Muted)', '--uma-text-muted'],
  ['accent', '강조 (Brass)', '--uma-accent'],
];
const FACTORS: [string, string][] = [
  ['청 스탯', '--uma-factor-stat'],
  ['적 적성', '--uma-factor-aptitude'],
  ['녹 고유', '--uma-factor-unique'],
  ['흰 스킬', '--uma-factor-skill'],
];
const STATUS: [string, string][] = [
  ['통과', '--uma-ok'],
  ['주의', '--uma-warn'],
  ['미달', '--uma-danger'],
];
const TYPE: [string, string, number][] = [
  ['40', '--uma-text-3xl', 800],
  ['28', '--uma-text-2xl', 800],
  ['23', '--uma-text-xl', 600],
  ['19', '--uma-text-lg', 600],
  ['16', '--uma-text-md', 400],
  ['14', '--uma-text-sm', 400],
  ['12', '--uma-text-xs', 400],
];

const RUNNERS = [
  { value: 'special-week', label: '스페셜 위크', keywords: ['Special Week'], description: '선행' },
  {
    value: 'silence-suzuka',
    label: '사일런스 스즈카',
    keywords: ['Silence Suzuka'],
    description: '도주',
  },
  { value: 'tokai-teio', label: '토카이 테이오', keywords: ['Tokai Teio'], description: '선행' },
  { value: 'maruzensky', label: '마루젠스키', keywords: ['Maruzensky'], description: '도주' },
  { value: 'oguri-cap', label: '오구리 캡', keywords: ['Oguri Cap'], description: '차분' },
];

const SKILLS = [
  { id: 's1', name: '코너 회복', grade: '필수', pt: 170, score: 92 },
  { id: 's2', name: '직선 가속', grade: '권장', pt: 160, score: 81 },
  { id: 's3', name: '선두의 경치', grade: '권장', pt: 180, score: 77 },
  { id: 's4', name: '앞을 노려라', grade: '선택', pt: 120, score: 54 },
  { id: 's5', name: '지구력 강화', grade: '선택', pt: 110, score: 41 },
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
    <section class="g-section" data-shot={id} aria-labelledby={`g-${id}`}>
      <h2 class="g-section__title" id={`g-${id}`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Swatch({ name, sub, v }: { name: string; sub?: string; v: string }) {
  return (
    <div class="g-swatch">
      <span class="g-swatch__chip" style={{ background: `var(${v})` }} />
      <span class="g-swatch__name">{name}</span>
      {sub && <span class="g-swatch__sub">{sub}</span>}
    </div>
  );
}

export default function GalleryPage({ query }: FeaturePageProps) {
  const density = useSignal<Density>('comfortable');
  const tab = useSignal('runners');
  const seg = useSignal('cards');
  const pick = useSignal<string | null>('tokai-teio');
  const filters = useSignal<string[]>(['owned']);
  const page = useSignal(3);
  const text = useSignal('');
  const search = useSignal('스페');
  const sel = useSignal('turf');
  const chk = useSignal(true);
  const sw = useSignal(true);
  const dialog = useSignal(false);
  const steps = useSignal(false);
  const drawer = useSignal(false);
  const drawerDocked = useSignal(false);
  const selectedRow = useSignal<string | null>('s2');

  // ?theme=dark|light: 저장하지 않고 미리 보기(캡처용)
  useLayoutEffect(() => {
    const t = query.get('theme');
    if (t === 'dark' || t === 'light') applyColorMode(t);
  }, [query.get('theme')]);

  const toggle = (f: string) =>
    (filters.value = filters.value.includes(f)
      ? filters.value.filter((x) => x !== f)
      : [...filters.value, f]);

  return (
    <ThemeProvider density={density.value}>
      <PageHeader
        title="UI 갤러리"
        extra={<Badge tone="accent">개발용</Badge>}
        actions={
          <Segmented<Density>
            label="밀도"
            value={density.value}
            onChange={(d) => (density.value = d)}
            items={[
              { value: 'comfortable', label: '기본' },
              { value: 'compact', label: '조밀' },
            ]}
          />
        }
      />

      <div class="g-grid">
        <Section id="color" title="색">
          <div class="g-swatches">
            {COLORS.map(([n, s, v]) => (
              <Swatch key={v} name={n} sub={s} v={v} />
            ))}
          </div>
          <div class="g-swatches g-swatches--small">
            {FACTORS.map(([n, v]) => (
              <Swatch key={v} name={n} v={v} />
            ))}
            {STATUS.map(([n, v]) => (
              <Swatch key={v} name={n} v={v} />
            ))}
          </div>
        </Section>

        <Section id="type" title="글자">
          <div class="g-type">
            {TYPE.map(([size, v, w]) => (
              <div key={size} class="g-type__row">
                <span class="g-type__meta uma-num">
                  {size}, {w}
                </span>
                <span
                  style={{
                    fontSize: `var(${v})`,
                    fontWeight: w,
                    letterSpacing: w === 800 ? '-0.02em' : undefined,
                  }}
                >
                  {Number(size) >= 23
                    ? '12월 챔피언스 미팅'
                    : '선행으로 코너를 돌아 직선에서 앞선다'}
                </span>
              </div>
            ))}
            <div class="g-type__row">
              <span class="g-type__meta">숫자</span>
              <Stat label="남는 Pt" value="1,240" unit="Pt" accent />
            </div>
          </div>
        </Section>
      </div>

      <Section id="rail" title="코스 레일">
        <div class="g-stack">
          <div>
            <div class="g-caption">목표 코스 분석, 한신 잔디 2200m</div>
            <CourseRail
              label="한신 잔디 2200m, 종반 1467m부터, 코너 회복 발동 구간 1000~1300m"
              length={2200}
              format={(v) => `${v}m`}
              segments={[
                { from: 0, to: 420, kind: 'straight', label: '직선' },
                { from: 420, to: 800, kind: 'corner', label: '1~2코너' },
                { from: 800, to: 1100, kind: 'straight', label: '직선' },
                { from: 1100, to: 1700, kind: 'corner', label: '3~4코너' },
                { from: 1700, to: 2200, kind: 'straight', label: '최종 직선' },
              ]}
              slopes={[
                { from: 1250, to: 1450, kind: 'downhill' },
                { from: 1950, to: 2100, kind: 'uphill' },
              ]}
              ranges={[
                { from: 1100, to: 1400, label: '코너 회복' },
                { from: 1850, to: 2050, label: '직선 가속' },
              ]}
              markers={[{ at: 1467, label: '종반', tone: 'accent' }]}
            />
          </div>
          <div>
            <div class="g-caption">육성 진행, 72턴</div>
            <CourseRail
              label="육성 진행, 지금 41턴, 목표 레이스 60턴"
              length={72}
              step={6}
              format={(v) => `${v}`}
              segments={[
                { from: 0, to: 24, label: '주니어' },
                { from: 24, to: 48, label: '클래식' },
                { from: 48, to: 72, label: '시니어' },
              ]}
              markers={[
                { at: 36, label: '일본 더비' },
                { at: 60, label: '목표: 아리마 기념', tone: 'accent' },
              ]}
              current={41}
            />
          </div>
          <div>
            <div class="g-caption">미래시 타임라인, 주 단위</div>
            <CourseRail
              label="미래시 타임라인, 3주차부터 5주차까지 쥬얼 부족"
              length={12}
              step={1}
              format={(v) => `${v + 1}주`}
              ranges={[{ from: 3, to: 5, label: '쥬얼 부족', tone: 'danger' }]}
              markers={[
                { at: 2, label: '픽업 A' },
                { at: 2.3, label: '픽업 겹침' },
                { at: 2.6, label: '픽업 겹침 2' },
                { at: 7, label: '픽업 B', tone: 'accent' },
              ]}
            />
          </div>
        </div>
      </Section>

      <div class="g-grid">
        <Section id="pedigree" title="혈통서 괄호선">
          <PedigreeLines
            label="가계도: 주인공, 부모 2, 조부모 4"
            draw
            root={{
              id: 'me',
              content: <ImageCard alt="주인공" title="주인공" size={48} />,
              parents: [
                {
                  id: 'p1',
                  content: '스페셜 위크',
                  parents: [
                    { id: 'g1', content: '사일런스 스즈카' },
                    { id: 'g2', content: '엘 콘도르 파사' },
                  ],
                },
                {
                  id: 'p2',
                  content: '토카이 테이오',
                  parents: [
                    { id: 'g3', content: '메지로 맥퀸' },
                    { id: 'g4', content: '골드 쉽' },
                  ],
                },
              ],
            }}
          />
          <div class="g-caption">덱에서 카드가 주는 목표 스킬</div>
          <PedigreeLines
            label="서포트 카드에서 얻는 목표 스킬 3개"
            gap={20}
            root={{
              id: 'card',
              content: <ImageCard alt="서포트" size={48} ratio={0.75} limitBreak={4} />,
              parents: [
                { id: 'a', content: <Chip factor="white">코너 회복</Chip> },
                { id: 'b', content: <Chip factor="white">직선 가속</Chip> },
                { id: 'c', content: <Chip factor="white">선두의 경치</Chip> },
              ],
            }}
          />
        </Section>

        <Section id="cards" title="이미지 카드">
          <div class="g-cards">
            <ImageCard
              alt="스페셜 위크 [스페셜 드리머]"
              src={assetUrl('cards', '100101', 72, ASSET_BASE)}
              title="스페셜 위크"
              subtitle="스페셜 드리머"
              size={72}
            />
            <ImageCard
              alt="사일런스 스즈카 [사일런트 이노센스]"
              src={assetUrl('cards', '100201', 72, ASSET_BASE)}
              title="사일런스 스즈카"
              subtitle="미보유"
              size={72}
              owned={false}
            />
            <ImageCard
              alt="스페셜 위크 [일본 최고의 무대를]"
              src={assetUrl('supports', '30001', 72, ASSET_BASE)}
              title="스페셜 위크"
              subtitle="SSR 스피드"
              size={72}
              ratio={0.75}
              limitBreak={4}
              selected
            />
            <ImageCard
              alt="토카이 테이오 [꿈은 내걸으라고 있는 거야!]"
              src={assetUrl('supports', '30003', 72, ASSET_BASE)}
              title="토카이 테이오"
              subtitle="돌파 미입력"
              size={72}
              ratio={0.75}
              limitBreak={null}
            />
          </div>
          <div class="g-cards g-cards--sizes">
            {([32, 48, 72, 112] as const).map((sz) => (
              <ImageCard
                key={sz}
                alt={`${sz}px`}
                src={assetUrl('supports', '30002', sz, ASSET_BASE)}
                title={`${sz}`}
                size={sz}
                ratio={0.75}
                limitBreak={sz >= 48 ? 2 : undefined}
              />
            ))}
          </div>
        </Section>
      </div>

      <Section id="controls" title="버튼, 입력, 칩">
        <div class="g-row">
          <Button variant="primary" icon="check">
            반영
          </Button>
          <Button>가져오기</Button>
          <Button variant="ghost" icon="plus">
            추가
          </Button>
          <Button variant="danger" icon="trash">
            삭제
          </Button>
          <Button variant="primary" loading>
            자동 설계
          </Button>
          <Button disabled>비활성</Button>
          <IconButton icon="more" label="더보기" />
          <Tooltip content="툴팁은 짧게 한 줄">
            <Button size="sm">툴팁</Button>
          </Tooltip>
          <Popover
            trigger={
              <Button size="sm" iconEnd="chevron-down">
                보기
              </Button>
            }
            label="보기 설정"
          >
            {(close) => (
              <>
                <button type="button" class="uma-menu-item" onClick={close}>
                  <Icon name="cards" /> 격자
                </button>
                <button type="button" class="uma-menu-item" onClick={close}>
                  <Icon name="menu" /> 목록
                </button>
              </>
            )}
          </Popover>
        </div>
        <div class="g-form">
          <Field label="이름" help="ⓘ 도움말은 아이콘으로만">
            {(id) => (
              <Input
                id={id}
                value={text.value}
                onChange={(v) => (text.value = v)}
                placeholder="개체 이름"
              />
            )}
          </Field>
          <Field label="검색">
            {() => (
              <SearchInput
                label="캐릭터 검색"
                value={search.value}
                onChange={(v) => (search.value = v)}
              />
            )}
          </Field>
          <Field label="바닥">
            {(id) => (
              <Select
                id={id}
                value={sel.value}
                onChange={(v) => (sel.value = v)}
                options={[
                  { value: 'turf', label: '잔디' },
                  { value: 'dirt', label: '더트' },
                ]}
              />
            )}
          </Field>
          <div class="g-row g-row--end">
            <Checkbox label="보유만" checked={chk.value} onChange={(v) => (chk.value = v)} />
            <Switch label="미출시 포함" checked={sw.value} onChange={(v) => (sw.value = v)} />
          </div>
        </div>
        <ChipGroup label="필터">
          {[
            ['owned', '보유', 124],
            ['ssr', 'SSR', 58],
            ['speed', '스피드', 31],
            ['unset', '돌파 미입력', 6],
          ].map(([v, l, c]) => (
            <Chip
              key={v}
              selected={filters.value.includes(v as string)}
              onClick={() => toggle(v as string)}
              count={c as number}
            >
              {l}
            </Chip>
          ))}
        </ChipGroup>
        <div class="g-row">
          <Chip factor="blue">스피드 3</Chip>
          <Chip factor="red">잔디 2</Chip>
          <Chip factor="green">고유 1</Chip>
          <Chip factor="white">코너 회복</Chip>
          <Badge>기본</Badge>
          <Badge tone="accent" icon="star">
            현재 목표
          </Badge>
          <Badge tone="warn" icon="warning">
            예상
          </Badge>
          <Badge tone="ok" icon="success">
            통과
          </Badge>
          <Badge tone="danger" icon="error">
            미달
          </Badge>
          <Badge>종료</Badge>
          <Notice tone="warn">회복 스킬을 하나 더 고르면 종반까지 버텨요</Notice>
        </div>
      </Section>

      <Section id="data" title="표, 숫자, 그래프">
        <StatRow>
          <Stat
            label="목표 점수"
            value="87"
            unit="점"
            accent
            help="목표 레이스 기준 상위 스킬 충족도"
          />
          <Stat label="남는 Pt" value="1,240" unit="Pt" />
          <Stat label="보유" value="124" unit="/ 210" hint="SSR 58" />
        </StatRow>
        <Tabs
          label="표 종류"
          value={tab.value}
          onChange={(v) => (tab.value = v)}
          items={[
            { value: 'runners', label: '스킬 후보', icon: 'book' },
            { value: 'chart', label: '그래프', icon: 'activity' },
          ]}
        >
          {tab.value === 'runners' ? (
            <>
              <Table
                caption="스킬 후보"
                rows={SKILLS}
                rowKey={(r) => r.id}
                selectedKey={selectedRow.value}
                onRowClick={(r) => {
                  selectedRow.value = r.id;
                  drawer.value = true;
                }}
                initialSort={{ key: 'score', dir: 'desc' }}
                columns={[
                  { key: 'name', header: '스킬', sortValue: (r) => r.name },
                  {
                    key: 'grade',
                    header: '등급',
                    // 폰에서는 스킬 이름 아래 둘째 줄로 접는다
                    phone: { under: 'name' },
                    cell: (r) => (
                      <Badge tone={r.grade === '필수' ? 'accent' : 'neutral'}>{r.grade}</Badge>
                    ),
                  },
                  {
                    key: 'pt',
                    header: 'Pt',
                    numeric: true,
                    sortValue: (r) => r.pt,
                    phone: 'hide',
                  },
                  { key: 'score', header: '점수', numeric: true, sortValue: (r) => r.score },
                ]}
              />
              <div style={{ marginTop: '16px' }}>
                <Pagination page={page.value} pageCount={12} onChange={(p) => (page.value = p)} />
              </div>
            </>
          ) : (
            <Chart
              label="쥬얼 잔액 추이: 4주차 최저 1,200"
              labels={['1주', '2주', '3주', '4주', '5주', '6주', '7주', '8주']}
              series={[
                { name: '예상 잔액', data: [5200, 4100, 2600, 1200, 2400, 3500, 4300, 5100] },
                { name: '필요량', data: [3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000] },
              ]}
              baseline={{ value: 3000, label: '천장 1회' }}
            />
          )}
        </Tabs>
      </Section>

      <div class="g-grid">
        <Section id="picker" title="선택기, 세그먼트, 접이식">
          <Segmented
            label="보유 종류"
            value={seg.value}
            onChange={(v) => (seg.value = v)}
            items={[
              { value: 'cards', label: '육성 우마무스메' },
              { value: 'supports', label: '서포트' },
            ]}
          />
          <Picker
            label="캐릭터"
            options={RUNNERS}
            value={pick.value}
            onChange={(v) => (pick.value = v)}
            placeholder="이름이나 초성"
          />
          <Collapsible title="고급">
            <div class="g-stack">
              <ProgressBar label="탐색" value={64} />
              <ProgressBar label="불러오는 중" />
            </div>
          </Collapsible>
        </Section>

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
            <Button onClick={() => toast.success('12종 반영됨')}>토스트</Button>
            <Button
              onClick={() =>
                toast.error('이 파일은 읽을 수 없어요. 인자 공방 ZIP 백업을 선택하세요')
              }
            >
              오류
            </Button>
            <Button onClick={() => (dialog.value = true)}>확인 대화상자</Button>
            <Button onClick={() => (steps.value = true)}>단계형 대화상자</Button>
            <Button
              onClick={() => {
                drawerDocked.value = false;
                drawer.value = true;
              }}
            >
              상세 드로어
            </Button>
            <Button
              onClick={() => {
                drawerDocked.value = true;
                drawer.value = true;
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
      </div>

      <Section id="icons" title="아이콘 (Lucide 1.5px)">
        <div class="g-icons">
          {ICON_NAMES.map((n) => (
            <span key={n} class="g-icon" title={n}>
              <Icon name={n} />
              <code>{n}</code>
            </span>
          ))}
        </div>
      </Section>

      <StepDialog
        open={steps.value}
        onClose={() => (steps.value = false)}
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
        open={dialog.value}
        onClose={() => (dialog.value = false)}
        title="개체를 삭제할까요?"
        footer={
          <>
            <Button onClick={() => (dialog.value = false)}>취소</Button>
            <Button variant="danger" onClick={() => (dialog.value = false)}>
              삭제
            </Button>
          </>
        }
      >
        사진 3장도 함께 지워져요.
      </Dialog>
      <Drawer
        open={drawer.value}
        docked={drawerDocked.value}
        onClose={() => (drawer.value = false)}
        title={SKILLS.find((s) => s.id === selectedRow.value)?.name ?? '상세'}
        titleExtra={<Badge tone="accent">권장</Badge>}
        footer={
          <Button variant="primary" onClick={() => (drawer.value = false)}>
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
    </ThemeProvider>
  );
}
