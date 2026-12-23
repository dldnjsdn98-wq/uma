import { matchText } from '@uma/core';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';
import { revealList } from './reveal-list.ts';
import { scrollWithin } from './scroll.ts';
import { useUniqueId } from './uid.ts';

export interface PickerOption<V extends string = string> {
  value: V;
  label: string;
  /** 검색에만 쓰는 별칭(영문명, 줄임말 등) */
  keywords?: readonly string[];
  /** 오른쪽에 흐리게 보일 보조 정보 */
  description?: string;
  /** 앞에 붙일 요소(썸네일 등) */
  prefix?: ComponentChildren;
  disabled?: boolean;
}

export interface PickerProps<V extends string> {
  options: readonly PickerOption<V>[];
  value: V | null;
  onChange: (value: V) => void;
  /** 검색창 이름(스크린리더) */
  label: string;
  placeholder?: string;
  /**
   * inline: 목록이 항상 보임(대화상자 안 선택기)
   * popover: 검색창에 포커스하면 목록이 뜸
   */
  mode?: 'inline' | 'popover';
  /** 한 번에 그릴 최대 개수. 기본 200 */
  limit?: number;
  emptyText?: string;
  autoFocus?: boolean;
}

/**
 * 검색 선택기(combobox + listbox). 공백·초성·별칭으로 찾고 ↑↓·Enter·Esc로 고른다.
 */
export function Picker<V extends string>({
  options,
  value,
  onChange,
  label,
  placeholder = '검색',
  mode = 'inline',
  limit = 200,
  emptyText = '찾는 항목이 없습니다',
  autoFocus,
}: PickerProps<V>) {
  const id = useUniqueId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(mode === 'inline');
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(
    () => options.filter((o) => matchText(query, [o.label, ...(o.keywords ?? [])])).slice(0, limit),
    [options, query, limit],
  );

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, []);
  useEffect(() => scrollWithin(listRef.current, active), [active]);

  const choose = (o: PickerOption<V> | undefined) => {
    if (!o || o.disabled) return;
    onChange(o.value);
    if (mode === 'popover') {
      setOpen(false);
      setQuery('');
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const n = filtered.length;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setOpen(true);
        if (n) setActive((a) => (a + 1) % n);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setOpen(true);
        if (n) setActive((a) => (a - 1 + n) % n);
        break;
      case 'Home':
        if (open && n) {
          e.preventDefault();
          setActive(0);
        }
        break;
      case 'End':
        if (open && n) {
          e.preventDefault();
          setActive(n - 1);
        }
        break;
      case 'Enter':
        // 한글 조합을 끝내는 Enter는 고르기가 아니다(고른 뒤 남은 글자가 들어와 목록이 다시 뜰 수 있다)
        if (open && n && !e.isComposing) {
          e.preventDefault();
          choose(filtered[active]);
        }
        break;
      case 'Escape':
        if (query) {
          e.preventDefault();
          e.stopPropagation();
          setQuery('');
        } else if (mode === 'popover' && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        break;
    }
  };

  const showList = mode === 'inline' || open;

  // 목록이 열리거나 결과가 바뀔 때, 그리고 화면 키보드가 뜨고 질 때(창이나 보이는 화면의 크기가 바뀜) 자리를 맞춘다
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!showList || !focused || !list) return;
    const fit = () => inputRef.current && revealList(inputRef.current, list);
    fit();
    const targets = [window, window.visualViewport];
    for (const t of targets) t?.addEventListener('resize', fit);
    return () => {
      for (const t of targets) t?.removeEventListener('resize', fit);
      list.style.maxHeight = '';
    };
  }, [showList, focused, filtered]);

  const activeId = filtered[active] ? `${id}-opt-${active}` : undefined;

  return (
    <div class={`uma-picker${mode === 'popover' ? ' uma-picker--popover' : ''}`}>
      <div class="uma-search">
        <Icon name="search" />
        <input
          ref={inputRef}
          class="uma-input"
          type="search"
          role="combobox"
          aria-label={label}
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-activedescendant={showList ? activeId : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            // 고르면 목록이 닫히지만 포커스는 남는다. 이어서 치면 다시 연다
            setOpen(true);
          }}
          // 고른 뒤나 키보드만 닫은 뒤에는 초점이 남아 focus가 오지 않는다. 칸을 다시 누르면 연다(D172)
          onMouseDown={() => setOpen(true)}
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => {
            setFocused(false);
            if (mode === 'popover') setTimeout(() => setOpen(false), 120);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {showList && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          class="uma-picker__list"
          role="listbox"
          aria-label={label}
        >
          {filtered.length === 0 ? (
            <li class="uma-picker__empty" role="presentation">
              {emptyText}
            </li>
          ) : (
            filtered.map((o, i) => (
              <li
                key={o.value}
                id={`${id}-opt-${i}`}
                data-index={i}
                role="option"
                class="uma-picker__option"
                aria-selected={o.value === value}
                aria-disabled={o.disabled || undefined}
                data-active={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(o)}
              >
                {o.prefix}
                <span>{o.label}</span>
                {o.description && <span class="uma-picker__option-desc">{o.description}</span>}
                {o.value === value && <Icon name="check" />}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
