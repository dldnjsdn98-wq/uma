import { useEffect, useState } from 'preact/hooks';
import { persisted, type usePlatform } from '@uma/runtime';
import { Button, Field, HelpIcon, IconButton, Input, Popover, Switch, toast } from '@uma/ui';
import { m } from './messages.ts';
import { folderImportStore } from './store.ts';

const folderSettings = persisted(folderImportStore);

type PlatformFolders = NonNullable<ReturnType<typeof usePlatform>['folders']>;

/** 스크린샷 폴더 지정과 자동 가져오기 켜기(데스크톱) */
export function FolderMenu({ folders }: { folders: PlatformFolders }) {
  const [dir, setDir] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    folders
      .get()
      .then((f) => alive && setDir(f.screenshots))
      .catch(() => alive && setDir(null));
    return () => {
      alive = false;
    };
  }, [folders]);
  const enabled = folderSettings.value.value.enabled;

  const choose = () =>
    folders
      .choose('screenshots')
      .then((f) => f && setDir(f.screenshots))
      .catch(() => toast.error(m.folder.chooseFailed));
  const setEnabled = (on: boolean) => {
    if (on && !dir) {
      toast.error(m.folder.needFolder);
      return;
    }
    folderSettings
      .update((s) => ({ ...s, enabled: on }))
      .catch(() => toast.error(m.folder.saveFailed));
  };

  return (
    <Popover
      align="end"
      label={m.folder.menu}
      trigger={
        <IconButton
          icon="import"
          label={m.folder.menu}
          variant={enabled ? 'secondary' : 'ghost'}
          data-testid="screens-folder-menu"
        />
      }
    >
      <div class="screens-folder">
        <div class="screens-folder__row">
          <Switch checked={enabled} onChange={setEnabled} label={m.folder.auto} />
          <HelpIcon>{m.folder.autoHelp}</HelpIcon>
        </div>
        <Field label={m.folder.menu}>
          {(id) => (
            <Input
              id={id}
              readOnly
              value={dir ?? ''}
              placeholder={m.folder.unset}
              title={dir ?? ''}
              onChange={() => {}}
            />
          )}
        </Field>
        <div class="screens-folder__row">
          {dir && (
            <Button
              size="sm"
              icon="external"
              onClick={() =>
                void folders.open('screenshots').catch(() => toast.error(m.folder.openFailed))
              }
            >
              {m.folder.open}
            </Button>
          )}
          <Button size="sm" onClick={() => void choose()}>
            {dir ? m.folder.change : m.folder.choose}
          </Button>
        </div>
      </div>
    </Popover>
  );
}
