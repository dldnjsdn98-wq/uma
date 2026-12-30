import { signal, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { isBackupFolderUnset } from '@uma/platform';
import { backupSlices, getStorage, persisted, usePlatform } from '@uma/runtime';
import {
  BackupError,
  exportBackup,
  restoreBackup,
  unpackBackup,
  type CollectedBackup,
} from '@uma/storage';
import { Badge, Button, Checkbox, Collapsible, Dialog, Select, Switch, toast } from '@uma/ui';
import { runAutoBackup } from './auto-backup.ts';
import { bm } from './backup-messages.ts';
import { appFolders, loadFolders } from './folders-state.ts';
import './backup.css';
import { backupSettingsStore, type BackupSettings } from './backup-store.ts';
import { Row } from './SettingsRow.tsx';

const autoSettings = persisted(backupSettingsStore);
const ZIP_FILTER = [{ name: '인자 공방 백업', extensions: ['zip'] }];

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
      <Collapsible look="row" title={bm.scope} value={bm.picked(chosen.length, slices.length)}>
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
/** 복원하는 중. 화면을 떠났다 돌아와도 두 번 시작하지 않게 함께 둔다 */
const restoring = signal(false);

function ImportButton() {
  const platform = usePlatform();
  const known = new Set(backupSlices().map((s) => s.id));

  const pick = async () => {
    // 매번 새로 고르므로 같은 파일을 연속으로 골라도 된다(platform.files.open)
    let file: File | undefined;
    try {
      [file] = await platform.files.open({ filters: ZIP_FILTER });
    } catch (e) {
      console.error(e);
      toast.error(bm.openFailed);
      return;
    }
    if (!file) return;
    try {
      pending.value = await unpackBackup(file);
      skip.value = [];
    } catch (e) {
      console.error(e);
      toast.error(bm.badFile);
    }
  };
  const close = () => {
    if (!restoring.value) pending.value = null;
  };
  const confirm = async () => {
    const backup = pending.value;
    if (!backup || restoring.value) return;
    restoring.value = true;
    try {
      const only = backup.manifest.slices
        .map((s) => s.id)
        .filter((id) => known.has(id) && !skip.value.includes(id));
      // 저장소 전체를 떠 두고 가져온다: 어느 영역이든 교체 중 실패하면 가져오기 전 상태로 되돌린다
      const report = await restoreBackup(backupSlices(), backup, { only, storage: getStorage() });
      pending.value = null;
      toast.success(bm.restored(report.restored.length));
    } catch (e) {
      console.error(e);
      toast.error(bm.restoreFailed(e instanceof BackupError ? e.message : ''));
    } finally {
      restoring.value = false;
    }
  };
  const backup = pending.value;
  const selectable = backup?.manifest.slices.filter(
    (s) => known.has(s.id) && !skip.value.includes(s.id),
  );

  return (
    <>
      <Button icon="import" disabled={restoring.value} onClick={() => void pick()}>
        {bm.import}
      </Button>
      <Dialog
        open={!!backup}
        dismissible={!restoring.value}
        onClose={close}
        title={bm.confirmTitle}
        size="sm"
        footer={
          <Button
            variant="danger"
            size="lg"
            block
            loading={restoring.value}
            disabled={!selectable?.length}
            onClick={() => void confirm()}
          >
            {bm.replace}
          </Button>
        }
      >
        {backup && (
          <>
            <p>{bm.confirmBody(backup.manifest.createdDateKst)}</p>
            <Collapsible
              look="row"
              plain
              title={bm.importScope}
              value={bm.picked(selectable!.length, backup.manifest.slices.length)}
              // 이 앱에 없는 것이 있으면 무엇이 빠지는지 바로 보인다
              defaultOpen={backup.manifest.slices.some((s) => !known.has(s.id))}
            >
              <div class="shell-backup__checks">
                {backup.manifest.slices.map((s) =>
                  known.has(s.id) ? (
                    <Checkbox
                      key={s.id}
                      disabled={restoring.value}
                      label={
                        <>
                          {s.title}
                          {s.mediaCount > 0 && <Badge>{bm.media(s.mediaCount)}</Badge>}
                        </>
                      }
                      checked={!skip.value.includes(s.id)}
                      onChange={(on) =>
                        (skip.value = on
                          ? skip.value.filter((x) => x !== s.id)
                          : [...skip.value, s.id])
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
            </Collapsible>
          </>
        )}
      </Dialog>
    </>
  );
}

function AutoBackupRows() {
  const platform = usePlatform();
  const folder = platform.backupFolder!;
  const folders = platform.folders; // 폴더 위치·고르기는 데스크톱 설정의 '백업 폴더' 행(T17)
  const s = autoSettings.value.value;
  const listUnset = useSignal(false);
  const busy = useSignal(false);
  const save = (patch: Partial<BackupSettings>) =>
    autoSettings.update((c) => ({ ...c, ...patch })).catch(() => toast.error(bm.auto.saveFailed));

  // 폴더 위치는 데스크톱 설정과 같은 값(appFolders)을 본다. 폴더 API가 없으면 목록 읽기로 확인한다.
  useEffect(() => {
    if (folders) void loadFolders(folders).catch(() => undefined);
    else
      void folder.list().then(
        () => (listUnset.value = false),
        (e: unknown) => (listUnset.value = isBackupFolderUnset(e)),
      );
  }, []);
  const unset = folders ? appFolders.value !== null && !appFolders.value.backup : listUnset.value;

  const runNow = async () => {
    busy.value = true;
    try {
      const now = new Date();
      const name = await runAutoBackup(folder, backupSlices(), s.keep, now);
      // 성공 알림 하나만 띄운다(시각 저장 실패는 다음 자동 백업 판단에만 영향)
      await autoSettings.update((c) => ({ ...c, lastAutoAt: now.toISOString() })).catch(() => {});
      toast.success(bm.auto.done(name));
    } catch (e) {
      console.error(e);
      if (isBackupFolderUnset(e)) listUnset.value = true;
      toast.error(bm.auto.failed);
    } finally {
      busy.value = false;
    }
  };

  return (
    <>
      <Row label={bm.auto.label} help={bm.auto.help}>
        <div class="shell-backup__actions">
          {unset && (
            <Badge tone="warn" icon="warning" title={bm.auto.folderUnsetTip}>
              {bm.auto.folderUnset}
            </Badge>
          )}
          <Button size="sm" loading={busy.value} disabled={unset} onClick={() => void runNow()}>
            {bm.auto.runNow}
          </Button>
          <Switch
            label={<span class="uma-visually-hidden">{bm.auto.label}</span>}
            checked={s.auto}
            onChange={(auto) => void save({ auto })}
          />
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
          {s.lastAutoAt
            ? new Date(s.lastAutoAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
            : bm.auto.never}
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
