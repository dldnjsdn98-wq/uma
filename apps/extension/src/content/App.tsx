import { useRef, useState } from 'preact/hooks';
import { Button, HelpIcon, IconButton } from '@uma/ui';
import type { PageEnv } from './env.ts';
import { FilterForm } from './FilterForm.tsx';
import { msg } from './messages.ts';
import { Results } from './Results.tsx';
import { useFriendFilter } from './useFriendFilter.ts';

/** 필터 버튼과 패널 틀(열고 닫기·초점). 상태는 useFriendFilter, 화면은 FilterForm·Results. */
export function App({ env }: { env: PageEnv }) {
  const [open, setOpen] = useState(false);
  const { settings, loaded, update, cutoff, list, rescan, found, limit, showMore } =
    useFriendFilter(env);
  const toggleRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLDivElement>(null);

  const focusIn = (ref: { current: HTMLElement | null }) =>
    requestAnimationFrame(() => ref.current?.querySelector('button')?.focus());
  const show = () => {
    rescan();
    setOpen(true);
    focusIn(closeRef);
  };
  const hide = () => {
    setOpen(false);
    focusIn(toggleRef);
  };
  /** 패널을 닫고 페이지를 움직인다 */
  const leave = (go: () => void) => {
    hide();
    go();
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
          {/* 저장된 조건을 알기 전에는 고칠 수 없게 한다(기본값으로 덮어쓰지 않도록) */}
          {loaded && (
            <FilterForm
              settings={settings}
              cutoff={cutoff}
              failed={list.failed}
              update={update}
              onSearch={() => leave(() => env.toSearch())}
            />
          )}
          <Results
            found={found}
            settings={settings}
            total={list.items.length}
            limit={limit}
            onMore={showMore}
            onReveal={(node) => leave(() => env.reveal(node))}
          />
        </div>

        <footer class="ext-foot">
          <Button icon="chevron-down" onClick={() => leave(() => env.toBottom())}>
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
