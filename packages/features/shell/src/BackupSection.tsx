import { signal, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { isBackupFolderUnset } from '@uma/platform';
import { backupSlices, persisted, usePlatform } from '@uma/runtime';
import {
  BackupError,
  exportBackup,
  restoreBackup,
  unpackBackup,
  type CollectedBackup,
} from '@uma/storage';
import {
  Badge,
  Button,
  Checkbox,
  Collapsible,
  Dialog,
  HelpIcon,
  Select,
  Switch,
  toast,
} from '@uma/ui';
import { runAutoBackup } from './auto-backup.ts';
import { bm } from './backup-messages.ts';
import './backup.css';
import { backupSettingsStore, type BackupSettings } from './backup-store.ts';

const autoSettings = persisted(backupSettingsStore);
const ZIP_FILTER = [{ name: '인자 공방 백업', extensions: ['zip'] }];

function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ComponentChildren;
}) {
  return (
    <div class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {label}
        {help && <HelpIcon label={`${label} 도움말`}>{help}</HelpIcon>}
      </span>
      {children}
    </div>
  );
}

function ExportRow() {
  const platform = usePlatform();
  const slices = backupSlices();
  const excluded = useSignal<string[]>([]);
  const busy = useSignal(false);
  const chosen = slices.filter((s) => !excluded.value.includes(s.id));

  const run = async () => {
    if (!chosen.length) return toast.error(bm.nothingSelected);
    busy.value = true;
    try {
      const out = await exportBackup(slices, {
        ...(chosen.length < slices.length ? { only: chosen.map((s) => s.id) } : {}),
        app: { version: platform.info.appVersion, platform: platform.kind },
      });
      const r = await platform.files.save({
        suggestedName: out.fileName,
        data: out.blob,
        filters: ZIP_FILTER,
      });
      if (r.saved) toast.success(bm.exported(out.manifest.slices.length));
    } catch (e) {
      console.error(e);
      toast.error(bm.exportFailed);
    } finally {
      busy.value = false;
    }
  };

  return (
    <>
      <Row label={bm.exportLabel} help={bm.exportHelp}>
        <div class="shell-backup__actions">
          <Button icon="download" loading={busy.value} onClick={run}>
            {bm.export}
          </Button>
          <ImportButton />
        </div>
      </Row>
      <Collapsible title={bm.scope}>
        <div class="shell-backup__checks">
          {slices.map((s) => (
            <Checkbox
              key={s.id}
              label={s.title}
              checked={!excluded.value.includes(s.id)}
              onChange={(on) =>
                (excluded.value = on
                  ? excluded.value.filter((x) => x !== s.id)
                  : [...excluded.value, s.id])
              }
            />
          ))}
        </div>
      </Collapsible>
    </>
  );
}

/** 확인을 기다리는 가져오기(화면이 다시 그려져도 남게 모듈에 둔다) */
const pending = signal<CollectedBackup | null>(null);
const skip = signal<string[]>([]);

function ImportButton() {
  const platform = usePlatform();
  const busy = useSignal(false);
  const known = new Set(backupSlices().map((s) => s.id));

  const pick = async () => {
    // 매번 새로 고르므로 같은 파일을 연속으로 골라도 된다(platform.files.open)
    const [file] = await platform.files.open({ filters: ZIP_FILTER });
    if (!file) return;
    try {
      pending.value = await unpackBackup(file);
      skip.value = [];
    } catch (e) {
      console.error(e);
      toast.error(bm.badFile);
    }
  };
  const confirm = async () => {
    const backup = pending.value;
    if (!backup) return;
    busy.value = true;
    try {
      const only = backup.manifest.slices
        .map((s) => s.id)
        .filter((id) => known.has(id) && !skip.value.includes(id));
      const report = await restoreBackup(backupSlices(), backup, { only });
      pending.value = null;
      toast.success(bm.restored(report.restored.length));
    } catch (e) {
      console.error(e);
      toast.error(bm.restoreFailed(e instanceof BackupError ? e.message : ''));
    } finally {
      busy.value = false;
    }
  };
  const backup = pending.value;
  const selectable = backup?.manifest.slices.filter(
    (s) => known.has(s.id) && !skip.value.includes(s.id),
  );

  return (
    <>
      <Button icon="upload" onClick={() => void pick()}>
        {bm.import}
      </Button>
      <Dialog
        open={!!backup}
        onClose={() => (pending.value = null)}
        title={bm.confirmTitle}
        size="sm"
        footer={
          <>
            <Button onClick={() => (pending.value = null)}>{bm.cancel}</Button>
            <Button
              variant="danger"
              loading={busy.value}
              disabled={!selectable?.length}
              onClick={() => void confirm()}
            >
              {bm.replace}
            </Button>
          </>
        }
      >
        {backup && (
          <div class="shell-backup__checks">
            <p>{bm.confirmBody(backup.manifest.createdDateKst)}</p>
            {backup.manifest.slices.map((s) =>
              known.has(s.id) ? (
                <Checkbox
                  key={s.id}
                  label={
                    <>
                      {s.title}
                      {s.mediaCount > 0 && <Badge>{bm.media(s.mediaCount)}</Badge>}
                    </>
                  }
                  checked={!skip.value.includes(s.id)}
                  onChange={(on) =>
                    (skip.value = on ? skip.value.filter((x) => x !== s.id) : [...skip.value, s.id])
                  }
                />
              ) : (
                <Checkbox
                  key={s.id}
                  disabled
                  checked={false}
                  onChange={() => {}}
                  label={
                    <>
                      {s.title} <Badge tone="warn">{bm.notInApp}</Badge>
                    </>
                  }
                />
              ),
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}

function AutoBackupRows() {
  const platform = usePlatform();
  const folder = platform.backupFolder!;
  const folders = platform.folders; // 폴더 고르기는 T17 폴더 설정
  const s = autoSettings.value.value;
  const unset = useSignal(false);
  const busy = useSignal(false);
  /** 고른 백업 폴더 경로(데스크톱 폴더 설정. 정하지 않았으면 null) */
  const path = useSignal<string | null>(null);
  const save = (patch: Partial<BackupSettings>) =>
    autoSettings.update((c) => ({ ...c, ...patch })).catch(() => toast.error(bm.auto.failed));

  const check = () =>
    Promise.all([
      folders?.get().then(
        (f) => (path.value = f.backup),
        () => undefined,
      ),
      folder.list().then(
        () => (unset.value = false),
        (e: unknown) => (unset.value = isBackupFolderUnset(e)),
      ),
    ]);
  useEffect(() => void check(), []);

  const runNow = async () => {
    busy.value = true;
    try {
      const now = new Date();
      const name = await runAutoBackup(folder, backupSlices(), s.keep, now);
      await save({ lastAutoAt: now.toISOString() });
      toast.success(bm.auto.done(name));
    } catch (e) {
      console.error(e);
      if (isBackupFolderUnset(e)) unset.value = true;
      toast.error(bm.auto.failed);
    } finally {
      busy.value = false;
    }
  };

  return (
    <>
      <Row label={bm.auto.label} help={bm.auto.help}>
        <Switch
          label={<span class="uma-visually-hidden">{bm.auto.label}</span>}
          checked={s.auto}
          onChange={(auto) => void save({ auto })}
        />
      </Row>
      <Row label={bm.auto.folder}>
        {path.value && (
          <span class="uma-shell-settings__value uma-shell-settings__path" title={path.value}>
            {path.value}
          </span>
        )}
        <div class="shell-backup__actions">
          {unset.value && (
            <Badge tone="warn" icon="warning">
              {bm.auto.folderUnset}
            </Badge>
          )}
          {folders && path.value && (
            <Button
              size="sm"
              icon="external"
              onClick={() =>
                void folders.open('backup').catch(() => toast.error(bm.auto.openFailed))
              }
            >
              {bm.auto.openFolder}
            </Button>
          )}
          {folders && (
            <Button
              size="sm"
              onClick={async () => {
                if (await folders.choose('backup')) await check();
              }}
            >
              {path.value ? bm.auto.changeFolder : bm.auto.chooseFolder}
            </Button>
          )}
          <Button
            size="sm"
            loading={busy.value}
            disabled={unset.value}
            onClick={() => void runNow()}
          >
            {bm.auto.runNow}
          </Button>
        </div>
      </Row>
      {s.auto && (
        <>
          <Row label={bm.auto.interval}>
            <Select<'1' | '7'>
              label={bm.auto.interval}
              value={String(s.intervalDays) as '1' | '7'}
              onChange={(v) => void save({ intervalDays: v === '7' ? 7 : 1 })}
              options={[
                { value: '1', label: bm.auto.daily },
                { value: '7', label: bm.auto.weekly },
              ]}
            />
          </Row>
          <Row label={bm.auto.keep}>
            <Select<string>
              label={bm.auto.keep}
              value={String(s.keep)}
              onChange={(v) => void save({ keep: Number(v) })}
              options={[5, 10, 30].map((n) => ({ value: String(n), label: bm.auto.keepOption(n) }))}
            />
          </Row>
        </>
      )}
      <Row label={bm.auto.last}>
        <span class="uma-shell-settings__value uma-num">
          {s.lastAutoAt ? new Date(s.lastAutoAt).toLocaleString('ko-KR') : bm.auto.never}
        </span>
      </Row>
    </>
  );
}

/** 설정 화면의 백업 섹션: ZIP 내보내기·가져오기(부분 포함), 데스크톱 자동 백업. */
export function BackupSection() {
  const platform = usePlatform();
  return (
    <section>
      <h2 class="uma-section-title">{bm.section}</h2>
      <ExportRow />
      {platform.has('backupFolder') && platform.backupFolder && <AutoBackupRows />}
    </section>
  );
}
