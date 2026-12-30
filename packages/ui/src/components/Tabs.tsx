import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Icon } from './Icon.tsx';
import { scrollIntoRow } from './scroll.ts';
import { useUniqueId } from './uid.ts';

export interface TabItem<V extends string = string> {
  value: V;
  label: ComponentChildren;
  icon?: IconName;
  disabled?: boolean;
}

export interface TabsProps<V extends string> {
  items: readonly TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  /** 패널 내용. 있으면 tabpanel로 감싼다. */
  children?: ComponentChildren;
  label?: string;
}

function moveFocus(
  list: HTMLElement | null,
  from: number,
  dir: 1 | -1 | 'first' | 'last',
): number | null {
  if (!list) return null;
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const n = tabs.length;
  if (!n) return null;
  let i = dir === 'first' ? 0 : dir === 'last' ? n - 1 : from;
  for (let step = 0; step < n; step++) {
    if (dir === 1 || dir === -1) i = (i + dir + n) % n;
    const t = tabs[i]!;
    if (!t.disabled) {
      t.focus();
      return i;
    }
    if (dir === 'first') i = (i + 1) % n;
    if (dir === 'last') i = (i - 1 + n) % n;
  }
  return null;
}

/** 탭. 방향키·Home·End로 옮기고 옮기면 바로 선택된다(WAI-ARIA 자동 활성화). */
export function Tabs<V extends string>({ items, value, onChange, children, label }: TabsProps<V>) {
  const id = useUniqueId();
  const listRef = useRef<HTMLDivElement>(null);
  const current = Math.max(
    0,
    items.findIndex((t) => t.value === value),
  );
  // 탭이 넘칠 때 고른 탭이 보이게 탭 줄 안에서만 스크롤한다(폰, UI/UX #23)
  useLayoutEffect(() => {
    const row = listRef.current;
    scrollIntoRow(row, row?.querySelector<HTMLElement>('[aria-selected="true"]') ?? null);
  }, [value]);

  const onKeyDown = (e: KeyboardEvent) => {
    const map: Record<string, 1 | -1 | 'first' | 'last'> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      Home: 'first',
      End: 'last',
    };
    const dir = map[e.key];
    if (!dir) return;
    e.preventDefault();
    const i = moveFocus(listRef.current, current, dir);
    if (i !== null) onChange(items[i]!.value);
  };

  return (
    <div class="uma-tabs">
      <div
        ref={listRef}
        class="uma-tabs__list"
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        {items.map((t) => {
          const selected = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              id={`${id}-tab-${t.value}`}
              class="uma-tabs__tab"
              aria-selected={selected}
              aria-controls={children !== undefined ? `${id}-panel` : undefined}
              tabIndex={selected ? 0 : -1}
              disabled={t.disabled}
              onClick={() => onChange(t.value)}
            >
              {t.icon && <Icon name={t.icon} />}
              {t.label}
            </button>
          );
        })}
      </div>
      {children !== undefined && (
        <div
          class="uma-tabs__panel"
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${value}`}
          tabIndex={0}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export interface SegmentedItem<V extends string = string> extends TabItem<V> {
  /** 이름 아래 둘째 줄: 고르는 데 쓰는 수(`17개`) */
  detail?: ComponentChildren;
}

export interface SegmentedProps<V extends string> {
  items: readonly SegmentedItem<V>[];
  value: V;
  onChange: (value: V) => void;
  label: string;
  /** 폭을 꽉 채우고 항목이 똑같이 나눠 갖는다(추천 1~4 바꿔 보기) */
  block?: boolean;
}

/** 몇 개 중 하나 고르기(라디오 그룹). 테마 선택 같은 작은 설정에 쓴다. */
export function Segmented<V extends string>({
  items,
  value,
  onChange,
  label,
  block,
}: SegmentedProps<V>) {
  const onKeyDown = (e: KeyboardEvent) => {
    const i = items.findIndex((t) => t.value === value);
    const d =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!d) return;
    e.preventDefault();
    // 비활성 항목은 건너뛴다(모두 비활성이면 그대로)
    const n = items.length;
    let next: SegmentedItem<V> | undefined;
    for (let step = 1; step <= n && !next; step++) {
      const c = items[(i + d * step + n * step) % n]!;
      if (!c.disabled) next = c;
    }
    if (!next || next.value === value) return;
    onChange(next.value);
    const el = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
      `[data-value="${next.value}"]`,
    );
    el?.focus();
  };
  return (
    <div
      class={`uma-segmented${block ? ' uma-segmented--block' : ''}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {items.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          data-value={t.value}
          class="uma-segmented__item"
          aria-checked={t.value === value}
          tabIndex={t.value === value ? 0 : -1}
          disabled={t.disabled}
          onClick={() => onChange(t.value)}
        >
          {t.icon && <Icon name={t.icon} />}
          {t.detail === undefined ? (
            t.label
          ) : (
            <span class="uma-segmented__pair">
              {/* 공백: 스크린리더가 '추천 1'과 '17개'를 붙여 읽지 않게 */}
              <span>{t.label}</span> <strong class="uma-segmented__detail">{t.detail}</strong>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
