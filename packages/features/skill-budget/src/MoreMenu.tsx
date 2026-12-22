/** 더 보기: 백업 저장·불러오기(SPB-08), 초기화 */
import { usePlatform } from '@uma/runtime';
import { Icon, IconButton, Popover, toast } from '@uma/ui';
import type { BudgetData } from './data.ts';
import { m } from './messages.ts';
import { backupFileName, parseBackup, toBackupJson } from './model.ts';
import { save } from './save.ts';
import { budgetState } from './state.ts';

export function MoreMenu({ data, onReset }: { data: BudgetData; onReset: () => void }) {
  const platform = usePlatform();
  const exportJson = async () => {
    const r = await platform.files.save({
      suggestedName: backupFileName(),
      data: new Blob([toBackupJson(budgetState.value.value)], { type: 'application/json' }),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.saved) toast.success(m.backup.exported);
  };
  const importJson = async () => {
    const [file] = await platform.files.open({ filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file) return;
    const r = parseBackup(await file.text(), data.index.byId);
    if (!r.ok) {
      toast.error(m.backup.errors[r.error]);
      return;
    }
    if (await save(() => r.state)) toast.success(m.backup.restored);
  };
  return (
    <Popover
      align="end"
      label={m.more}
      trigger={<IconButton variant="ghost" icon="more" label={m.more} />}
    >
      {(close) => (
        <div role="menu" aria-label={m.more}>
          {(
            [
              ['download', m.backup.export, exportJson],
              ['upload', m.backup.import, importJson],
              ['trash', m.reset, onReset],
            ] as const
          ).map(([icon, label, run]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              class="uma-menu-item"
              onClick={() => {
                close();
                void run();
              }}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
