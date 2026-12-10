import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  Badge,
  Button,
  Chip,
  Collapsible,
  EmptyState,
  Field,
  HelpIcon,
  IconButton,
  ImageCard,
  Input,
  Segmented,
  Select,
  Switch,
  Table,
  type Column,
} from '@uma/ui';
import {
  BLUE_FACTORS,
  DEFAULT_SETTINGS,
  INVEN_KIND_COLOR,
  INVEN_KIND_LABEL,
  LIMITS,
  RED_FACTORS,
  matchesFriend,
  recentCutoff,
  sanitizeSettings as sanitize,
  summarizeFriend,
  type ColorCondition,
  type FactorClassifier,
  type FilterSettings,
  type FriendSummary,
  type ParsedList,
  type Portrait,
  type SummaryRow,
} from '../engine/index.ts';
import { msg } from './messages.ts';

const PAGE = 50;

/** 페이지·저장소와 닿는 부분(테스트에서 바꿔 끼운다) */
export interface PageEnv {
  /** 지금 페이지의 친구 목록을 읽는다 */
  scan(): ParsedList;
  /** 목록이 바뀌면 부른다. 해제 함수를 돌려준다 */
  watch(onChange: () => void): () => void;
  /** 원문 게시물로 스크롤 */
  reveal(node: Element): void;
  /** 인벤 기본 검색으로 스크롤 */
  toSearch(): void;
  /** 페이지 맨 아래로(인벤 무한 스크롤) */
  toBottom(): void;
  loadSettings(): Promise<unknown>;
  saveSettings(s: FilterSettings): void;
  classify: FactorClassifier;
  now?: () => Date;
}

const toCount = (v: string, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
};

function NumberField(props: {
  label: string;
  help?: string;
  value: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <Field label={props.label} help={props.help}>
      {(id) => (
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={props.max}
          class="ext-num"
          value={String(props.value)}
          onChange={(v) => props.onChange(toCount(v, props.max))}
        />
      )}
    </Field>
  );
}

function ColorRow(props: {
  label: string;
  names: readonly string[];
  value: ColorCondition;
  onChange: (c: ColorCondition) => void;
}) {
  const options = [
    { value: '', label: msg.anyKind },
    ...props.names.map((n) => ({ value: n, label: n })),
  ];
  return (
    <div class="ext-row">
      <Field label={props.label}>
        {(id) => (
          <Select
            id={id}
            value={props.value.name}
            options={options}
            onChange={(name) => props.onChange({ ...props.value, name })}
          />
        )}
      </Field>
      <NumberField
        label={msg.colorStars}
        help={msg.colorHelp}
        value={props.value.minStars}
        max={LIMITS.colorStars}
        onChange={(minStars) => props.onChange({ ...props.value, minStars })}
      />
    </div>
  );
}

function Person({ p, label }: { p: Portrait; label: string }) {
  const name = p.name ?? msg.unknownName;
  return (
    <ImageCard
      src={p.src ?? undefined}
      alt={`${label} ${name}`}
      title={name}
      subtitle={msg.g1Wins(p.g1Wins)}
      size={48}
    />
  );
}

const stars = (n: number | null) => (n === null ? msg.unknown : String(n));

const detailColumns: Column<SummaryRow>[] = [
  { key: 'name', header: msg.colName },
  {
    key: 'kind',
    header: msg.colKind,
    cell: (r) => (
      <Chip factor={INVEN_KIND_COLOR[r.kind]}>
        {r.category === INVEN_KIND_LABEL[r.kind]
          ? r.category
          : `${INVEN_KIND_LABEL[r.kind]}·${r.category}`}
      </Chip>
    ),
  },
  {
    key: 'main',
    header: msg.colMain,
    numeric: true,
    cell: (r) => stars(r.main),
    sortValue: (r) => r.main ?? -1,
  },
  {
    key: 'total',
    header: msg.colTotal,
    numeric: true,
    cell: (r) => stars(r.total),
    sortValue: (r) => r.total ?? -1,
  },
];

function ResultRow({ s, onReveal }: { s: FriendSummary; onReveal: () => void }) {
  const r = s.record;
  const blue = s.rows.find((x) => x.kind === 'st' && (x.stars ?? 0) > 0);
  const red = s.rows.find((x) => x.kind === 'ap' && (x.stars ?? 0) > 0);
  const name = r.main.name ?? msg.unknownName;
  return (
    <li class="ext-result">
      <div class="ext-result__head">
        <div class="ext-portraits">
          <Person p={r.main} label={msg.mainLabel} />
          <Person p={r.parents[0]} label={msg.parentLabel(1)} />
          <Person p={r.parents[1]} label={msg.parentLabel(2)} />
        </div>
        <Button size="sm" icon="external" onClick={onReveal} aria-label={msg.originLabel(name)}>
          {msg.origin}
        </Button>
      </div>
      <div class="ext-chips">
        <Chip factor="white">{msg.white(s.whiteTypes)}</Chip>
        <Chip>{msg.skills(s.skillTypes)}</Chip>
        <Chip>{msg.whiteStars(s.whiteStars)}</Chip>
        {blue && <Chip factor="blue">{`${blue.name} ★${blue.stars}`}</Chip>}
        {red && <Chip factor="red">{`${red.name} ★${red.stars}`}</Chip>}
        <span class="ext-date">{r.date ?? msg.unknownDate}</span>
      </div>
      <Collapsible title={msg.details}>
        <Table
          columns={detailColumns}
          rows={s.rows}
          rowKey={(x) => x.key}
          caption={`${name} ${msg.details}`}
        />
      </Collapsible>
    </li>
  );
}

export function App({ env }: { env: PageEnv }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<FilterSettings>(() => structuredClone(DEFAULT_SETTINGS));
  const [list, setList] = useState<ParsedList>(() => env.scan());
  const [limit, setLimit] = useState(PAGE);
  const toggleRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  useEffect(() => env.watch(() => setList(env.scan())), [env]);

  useEffect(() => {
    let alive = true;
    env
      .loadSettings()
      .then((raw) => {
        if (alive && raw !== undefined) setSettings(sanitize(raw));
      })
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
      });
    return () => {
      alive = false;
    };
  }, [env]);

  const update = (patch: Partial<FilterSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    setLimit(PAGE);
    env.saveSettings(next);
  };

  const cutoff = recentCutoff(env.now?.() ?? new Date());
  const summaries = useMemo(
    () =>
      list.items.map((it) => ({
        node: it.node,
        s: summarizeFriend(it.record, env.classify, settings.scope),
      })),
    [list, settings.scope, env.classify],
  );
  const found = useMemo(
    () => summaries.filter(({ s }) => matchesFriend(s, settings, settings.recent ? cutoff : '')),
    [summaries, settings, cutoff],
  );

  const focusIn = (ref: { current: HTMLElement | null }) =>
    requestAnimationFrame(() => ref.current?.querySelector('button')?.focus());
  const show = () => {
    setList(env.scan());
    setOpen(true);
    focusIn(closeRef);
  };
  const hide = () => {
    setOpen(false);
    focusIn(toggleRef);
  };

  return (
    <>
      <div class="ext-toggle" ref={toggleRef} hidden={open}>
        <Button
          variant="primary"
          icon="filter"
          onClick={show}
          aria-expanded={open}
          aria-controls="uma-ext-panel"
        >
          {msg.toggle(found.length, list.items.length)}
        </Button>
      </div>
      <aside
        id="uma-ext-panel"
        class="ext-panel"
        aria-label={msg.panelLabel}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.defaultPrevented) hide();
        }}
      >
        <header class="ext-head">
          <h2 class="ext-title">{msg.title}</h2>
          <span class="ext-count" role="status">
            {msg.count(found.length, list.items.length)}
          </span>
          <div ref={closeRef}>
            <IconButton icon="close" label={msg.close} onClick={hide} />
          </div>
        </header>

        <div class="ext-body">
          <section class="ext-filters">
            <Field label={msg.scope} help={msg.scopeHelp}>
              {() => (
                <Segmented
                  label={msg.scope}
                  value={settings.scope}
                  onChange={(scope) => update({ scope })}
                  items={[
                    { value: 'main', label: msg.scopeMain },
                    { value: 'total', label: msg.scopeTotal },
                  ]}
                />
              )}
            </Field>
            <div class="ext-row">
              <NumberField
                label={msg.minWhite}
                help={msg.minWhiteHelp}
                value={settings.minWhite}
                max={LIMITS.count}
                onChange={(minWhite) => update({ minWhite })}
              />
              <NumberField
                label={msg.minSkills}
                help={msg.minSkillsHelp}
                value={settings.minSkills}
                max={LIMITS.count}
                onChange={(minSkills) => update({ minSkills })}
              />
            </div>
            <div class="ext-row">
              <NumberField
                label={msg.minG1}
                help={msg.minG1Help}
                value={settings.minG1}
                max={LIMITS.count}
                onChange={(minG1) => update({ minG1 })}
              />
              <Field label={msg.g1Scope}>
                {() => (
                  <Segmented
                    label={msg.g1Scope}
                    value={settings.g1Scope}
                    onChange={(g1Scope) => update({ g1Scope })}
                    items={[
                      { value: 'main', label: msg.g1Main },
                      { value: 'each', label: msg.g1Each },
                    ]}
                  />
                )}
              </Field>
            </div>
            <div class="ext-inline">
              <Switch
                checked={settings.recent}
                onChange={(recent) => update({ recent })}
                label={msg.recent}
              />
              <HelpIcon label={`${msg.recent} 도움말`}>{msg.recentHelp(cutoff)}</HelpIcon>
            </div>
            <Collapsible
              title={msg.colorSection}
              defaultOpen={
                !!(
                  settings.blue.name ||
                  settings.blue.minStars ||
                  settings.red.name ||
                  settings.red.minStars
                )
              }
            >
              <div class="ext-color">
                <ColorRow
                  label={msg.blue}
                  names={BLUE_FACTORS}
                  value={settings.blue}
                  onChange={(blue) => update({ blue })}
                />
                <ColorRow
                  label={msg.red}
                  names={RED_FACTORS}
                  value={settings.red}
                  onChange={(red) => update({ red })}
                />
              </div>
            </Collapsible>
            <div class="ext-inline">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => update(structuredClone(DEFAULT_SETTINGS))}
              >
                {msg.reset}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon="search"
                onClick={() => {
                  hide();
                  env.toSearch();
                }}
              >
                {msg.toSearch}
              </Button>
              {list.failed > 0 && (
                <Badge tone="warn" icon="warning">
                  {msg.failed(list.failed)}
                </Badge>
              )}
            </div>
          </section>

          {list.items.length === 0 ? (
            <EmptyState icon="users" title={msg.emptyList} />
          ) : found.length === 0 ? (
            <EmptyState icon="filter" title={msg.empty} />
          ) : (
            <ul class="ext-results">
              {found.slice(0, limit).map(({ s, node }) => (
                <ResultRow
                  key={s.record.id}
                  s={s}
                  onReveal={() => {
                    hide();
                    env.reveal(node);
                  }}
                />
              ))}
            </ul>
          )}
          {found.length > limit && (
            <Button block onClick={() => setLimit(limit + PAGE)}>
              {msg.showMore}
            </Button>
          )}
        </div>

        <footer class="ext-foot">
          <Button
            icon="chevron-down"
            onClick={() => {
              hide();
              env.toBottom();
            }}
          >
            {msg.loadMore}
          </Button>
          <HelpIcon label={`${msg.loadMore} 도움말`} placement="top">
            {msg.loadMoreHelp}
          </HelpIcon>
        </footer>
      </aside>
    </>
  );
}
