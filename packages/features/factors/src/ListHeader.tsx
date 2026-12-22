import { backupSlices, intents, navigate, persisted, usePlatform } from '@uma/runtime';
import { exportBackup } from '@uma/storage';
import { Button, HelpIcon, IconButton, PageHeader, Popover, toast } from '@uma/ui';
import { importLegacyFile } from './legacy-import.ts';
import { m } from './messages.ts';
import { REROLL_PATH } from './reroll/paths.ts';
import { deps } from './state.ts';
import { draftStore } from './store.ts';

const draft = persisted(draftStore);

/** 목록 머리말: 이어서 입력·영수증·추가, 더보기(기준·백업·현행 JSON 가져오기) */
export function ListHeader({ onCriteria }: { onCriteria: () => void }) {
  const platform = usePlatform();
  const doBackup = async () => {
    try {
      const out = await exportBackup(backupSlices(), {
        only: ['factors'],
        app: { version: platform.info.appVersion, platform: platform.kind },
      });
      const r = await platform.files.save({
        suggestedName: out.fileName,
        data: out.blob,
        filters: [{ name: 'ZIP', extensions: ['zip'] }],
      });
      if (r.saved) toast.success(m.backupSaved);
    } catch {
      toast.error(m.loadFailed);
    }
  };
  const doImport = async () => {
    const [file] = await platform.files.open({ filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file) return;
    try {
      const n = await importLegacyFile(deps(), file);
      toast.success(m.imported(n));
    } catch {
      toast.error(m.importFailed);
    }
  };

  return (
    <PageHeader
      title={m.title}
      extra={<HelpIcon>{m.scoreHelp}</HelpIcon>}
      actions={
        <>
          {draft.value.value.individual && (
            <Button variant="ghost" onClick={() => navigate('/factors/draft')}>
              {m.resumeDraft}
            </Button>
          )}
          {intents.has('receipts.openWithImages') && (
            <Button variant="ghost" icon="receipt" onClick={() => navigate('/receipts')}>
              {m.openReceipts}
            </Button>
          )}
          <Button variant="primary" icon="plus" onClick={() => navigate('/factors/new')}>
            {m.add}
          </Button>
          <Popover
            trigger={<IconButton icon="more" label="더보기" variant="ghost" />}
            align="end"
            label="더보기"
          >
            <div class="factors-menu">
              <Button variant="ghost" icon="sliders" onClick={() => onCriteria()}>
                {m.criteria}
              </Button>
              <Button variant="ghost" icon="compare" onClick={() => navigate(REROLL_PATH)}>
                {m.reroll}
              </Button>
              <Button variant="ghost" icon="download" onClick={doBackup}>
                {m.backup}
              </Button>
              <Button variant="ghost" icon="upload" onClick={doImport}>
                {m.importLegacy}
              </Button>
            </div>
          </Popover>
        </>
      }
    />
  );
}
