import { matchText } from '@uma/core';
import type { Command, CommandSource } from '@uma/schema';
import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Kbd } from './Badge.tsx';
import { Icon } from './Icon.tsx';
import { keepFocus, pushLayer } from './layers.ts';
import { scrollWithin } from './scroll.ts';
import { useUniqueId } from './uid.ts';

/** 고정 명령 목록을 질의로 거른다(CommandSource 구현용). 빈 질의면 앞에서 limit개. */
export function filterCommands(commands: readonly Command[], query: string, limit = 8): Command[] {
  const q = query.trim();
  const hits = q
    ? commands.filter((c) => matchText(q, [c.title, ...(c.keywords ?? [])]))
    : commands;
  return hits.slice(0, limit);
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  sources: readonly CommandSource[];
  placeholder?: string;
}

/**
 * 명령 팔레트(Ctrl/⌘+K): 검색, 메뉴 이동, 동작을 한 곳에서. 소스마다 결과를 받아 group별로 묶는다.
 * ↑↓로 옮기고 Enter로 실행, ESC로 닫는다. 셸이 단축키와 소스(메뉴 + FeatureModule.commands)를 연결한다.
 */
export function CommandPalette(props: CommandPaletteProps) {
  if (!props.open || typeof document === 'undefined') return null;
  return createPortal(<PaletteInner {...props} />, document.body);
}

/** 명령을 group별로 묶는다. 순서는 처음 나온 순서이고, i는 전체 목록에서의 자리(↑↓ 이동용) */
function groupCommands(items: readonly Command[]): [string, { c: Command; i: number }[]][] {
  const groups: [string, { c: Command; i: number }[]][] = [];
  items.forEach((c, i) => {
    const g = c.group ?? '';
    let entry = groups.find(([name]) => name === g);
    if (!entry) groups.push((entry = [g, []]));
    entry[1].push({ c, i });
  });
  return groups;
}

/** 결과 목록의 안쪽(group 제목과 항목) */
function Results({
  id,
  items,
  active,
  onActive,
  onRun,
}: {
  id: string;
  items: readonly Command[];
  active: number;
  onActive: (index: number) => void;
  onRun: (command: Command) => void;
}) {
  if (items.length === 0)
    return (
      <li class="uma-palette__empty" role="presentation">
        결과가 없어요
      </li>
    );
  return (
    <>
      {groupCommands(items).map(([name, entries]) => (
        <li key={name} role="presentation">
          {name && <div class="uma-palette__group">{name}</div>}
          <ul
            role="group"
            aria-label={name || undefined}
            style={{ listStyle: 'none', margin: 0, padding: 0 }}
          >
            {entries.map(({ c, i }) => (
              <li
                key={c.id}
                id={`${id}-${i}`}
                data-index={i}
                role="option"
                class="uma-palette__item"
                aria-selected={i === active}
                onMouseMove={() => onActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onRun(c)}
              >
                {c.icon && <Icon name={c.icon} />}
                <span>{c.title}</span>
                {c.hint && <span class="uma-palette__hint">{c.hint}</span>}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </>
  );
}

function PaletteInner({
  onClose,
  sources,
  placeholder = '검색하거나 이동할 곳을 입력',
}: CommandPaletteProps) {
  const id = useUniqueId();
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Command[]>([]);
  /** items가 어느 질의의 결과인지. 입력 직후 Enter는 새 결과가 올 때까지 기다린다 */
  const [itemsFor, setItemsFor] = useState<string | null>(null);
  const pendingEnter = useRef(false);
  const [active, setActive] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const pop = pushLayer({ panel, modal: true, onEscape: () => closeRef.current() });
    input.current?.focus();
    return () => {
      pop();
      if (previous && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(
      () => {
        void Promise.all(
          sources.map((s) => Promise.resolve(s(query)).catch(() => [] as Command[])),
        ).then((lists) => {
          if (!alive) return;
          const next = lists.flat();
          setItems(next);
          setItemsFor(query);
          setActive(0);
          if (pendingEnter.current) {
            pendingEnter.current = false;
            run(next[0]);
          }
        });
      },
      query ? 60 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, sources]);

  useEffect(() => scrollWithin(listRef.current, active), [active]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    void c.run();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const n = items.length;
    if (e.key === 'ArrowDown' && n) {
      e.preventDefault();
      setActive((a) => (a + 1) % n);
    } else if (e.key === 'ArrowUp' && n) {
      e.preventDefault();
      setActive((a) => (a - 1 + n) % n);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (itemsFor !== query)
        pendingEnter.current = true; // 결과가 아직 이전 질의 것
      else run(items[active]);
    }
  };

  return (
    <div
      class="uma-dialog-backdrop uma-dialog-backdrop--top"
      onMouseDown={(e) => {
        keepFocus(e);
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        class="uma-dialog uma-palette uma-glass"
        role="dialog"
        aria-modal="true"
        aria-label="명령 팔레트"
      >
        <div class="uma-palette__search">
          <Icon name="search" />
          <input
            ref={input}
            class="uma-palette__input"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={items[active] ? `${id}-${active}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={placeholder}
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <ul
          ref={listRef}
          id={`${id}-list`}
          class="uma-palette__list"
          role="listbox"
          aria-label="결과"
        >
          <Results id={id} items={items} active={active} onActive={setActive} onRun={run} />
        </ul>
        <div class="uma-palette__foot" aria-hidden="true">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> 이동
          </span>
          <span>
            <Kbd>Enter</Kbd> 실행
          </span>
          <span>
            <Kbd>Esc</Kbd> 닫기
          </span>
        </div>
      </div>
    </div>
  );
}
