import { navigate } from '@uma/runtime';
import { Icon, Popover } from '@uma/ui';
import { goalState, setActive } from './actions.ts';
import { m } from './messages.ts';

/** 상단 바 "현재 목표" 칩(APP 상단, GOAL-01). 누르면 목표 전환 메뉴 */
export function GoalChip() {
  const s = goalState.value.value;
  const active = s.goals.find((g) => g.id === s.activeId);
  if (!active) {
    return (
      <button
        type="button"
        class="uma-shell-goal uma-shell-goal--button"
        onClick={() => navigate('/goal', { query: { new: '1' } })}
      >
        <Icon name="target" />
        <span class="uma-shell-goal__text">{m.header.none}</span>
      </button>
    );
  }
  const label = `${active.name}, ${m.paces[active.pace]}`;
  return (
    <Popover
      label={m.header.switchLabel}
      trigger={
        <button
          type="button"
          class="uma-shell-goal uma-shell-goal--button uma-shell-goal--set"
          title={`${m.active}: ${label}`}
          data-testid="goal-chip"
        >
          <Icon name="target" />
          <span class="uma-shell-goal__text">{active.name}</span>
          {/* 각질은 말줄임에 잘리지 않게 따로 둔다(폰 상단 바, UI/UX #04) */}
          <span class="uma-shell-goal__pace">, {m.paces[active.pace]}</span>
          <Icon name="chevron-down" />
        </button>
      }
    >
      {(close) => (
        <div role="menu" aria-label={m.header.switchLabel}>
          {s.goals.map((g) => (
            <button
              key={g.id}
              type="button"
              role="menuitemradio"
              aria-checked={g.id === s.activeId}
              class="uma-menu-item"
              data-active={g.id === s.activeId}
              onClick={() => {
                close();
                void setActive(g.id);
              }}
            >
              <Icon name={g.id === s.activeId ? 'check' : 'target'} />
              {g.name}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            class="uma-menu-item"
            onClick={() => {
              close();
              navigate('/goal');
            }}
          >
            <Icon name="settings" />
            {m.header.manage}
          </button>
        </div>
      )}
    </Popover>
  );
}
