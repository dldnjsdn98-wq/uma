import { useSignal } from '@preact/signals';
import {
  Badge,
  Button,
  Checkbox,
  Chip,
  ChipGroup,
  Collapsible,
  Field,
  Icon,
  IconButton,
  Input,
  Notice,
  NumberField,
  Picker,
  Popover,
  ProgressBar,
  SearchInput,
  Segmented,
  Select,
  Switch,
  Tooltip,
} from '@uma/ui';
import { Section } from './Section.tsx';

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

/** 버튼, 입력, 칩, 배지 */
export function ControlSection() {
  const filters = useSignal<string[]>(['owned']);
  const text = useSignal('');
  const search = useSignal('스페');
  const distance = useSignal(1800);
  const sel = useSignal('turf');
  const chk = useSignal(true);
  const sw = useSignal(true);
  const toggle = (f: string) =>
    (filters.value = filters.value.includes(f)
      ? filters.value.filter((x) => x !== f)
      : [...filters.value, f]);

  return (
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
          align="end"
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
        <NumberField
          label="거리(m)"
          value={distance.value}
          onChange={(v) => (distance.value = v)}
          min={100}
          max={4000}
        />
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
  );
}

/** 선택기, 세그먼트, 접이식 */
export function PickerSection() {
  const seg = useSignal('cards');
  const pick = useSignal<string | null>('tokai-teio');
  return (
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
  );
}
