import { useRef } from 'preact/hooks';
import { backupSlices, intents, navigate, persisted, usePlatform } from '@uma/runtime';
import { exportBackup } from '@uma/storage';
import { Button, HelpIcon, IconButton, PageHeader, Popover, toast } from '@uma/ui';
import { importLegacyFile } from './legacy-import.ts';
import { m } from './messages.ts';
import { REROLL_PATH } from './reroll/paths.ts';
import { deps } from './state.ts';
import { draftStore } from './store.ts';

const draft = persisted(draftStore);

/** 게임 화면에서 바로 읽기(가져오기의 실시간 인식). 화면을 읽을 수 없는 곳에서는 두지 않는다 */
export const ReadButton = () => (
  <Button icon="screen" onClick={() => navigate('/import/live')}>
    {m.read}
  </Button>
);

/** 목록 머리말: 이어서 입력·영수증·추가, 더보기(기준·백업·현행 JSON 가져오기) */
export function ListHeader({ onCriteria }: { onCriteria: () => void }) {
  const platform = usePlatform();
  const menu = useRef<HTMLSpanElement>(null);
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

  /**
   * 메뉴를 닫고 포커스를 [더보기]로 옮긴 뒤 실행한다. 열어 둔 채 창을 띄우면, 창 안을 누를 때 메뉴가 닫히면서
   * 창이 포커스를 돌려줄 단추가 사라진다(D159)
   */
  const choose = (close: () => void, run: () => void) => () => {
    menu.current?.querySelector('button')?.focus();
    close();
    run();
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
          {platform.capture && <ReadButton />}
          <Button variant="primary" icon="plus" onClick={() => navigate('/factors/new')}>
            {m.add}
          </Button>
          <span ref={menu}>
            <Popover
              trigger={<IconButton icon="more" label="더보기" variant="ghost" />}
              align="end"
              label="더보기"
            >
              {(close) => (
                <div class="factors-menu">
                  <Button variant="ghost" icon="sliders" onClick={choose(close, onCriteria)}>
                    {m.criteria}
                  </Button>
                  <Button variant="ghost" icon="compare" onClick={() => navigate(REROLL_PATH)}>
                    {m.reroll}
                  </Button>
                  <Button variant="ghost" icon="download" onClick={choose(close, doBackup)}>
                    {m.backup}
                  </Button>
                  <Button variant="ghost" icon="upload" onClick={choose(close, doImport)}>
                    {m.importLegacy}
                  </Button>
                </div>
              )}
            </Popover>
          </span>
        </>
      }
    />
  );
}
