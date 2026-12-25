import { persisted, usePlatform } from '@uma/runtime';
import { PageHeader, toast } from '@uma/ui';
import { AboutSection } from './AboutSection.tsx';
import { AndroidSettings } from './AndroidSettings.tsx';
import { BackupSection } from './BackupSection.tsx';
import { DesktopSettings } from './DesktopSettings.tsx';
import { DiagnosticsSection } from './DiagnosticsSection.tsx';
import { DisplaySection } from './DisplaySection.tsx';
import { KrCalibrationSection } from './KrCalibrationSection.tsx';
import { settingsStore } from './settings.ts';

const settings = persisted(settingsStore);

export default function SettingsPage() {
  const s = settings.value.value;
  const platform = usePlatform();
  const save = (patch: Partial<typeof s>) =>
    void settings
      .update((c) => ({ ...c, ...patch }))
      .catch(() => toast.error('설정을 저장하지 못했어요'));

  return (
    <>
      <PageHeader title="설정" />
      <div class="uma-shell-settings">
        <DisplaySection value={s} onChange={save} />
        <KrCalibrationSection />
        <DesktopSettings platform={platform} />
        <AndroidSettings platform={platform} value={s} onChange={save} />
        <BackupSection />
        <AboutSection platform={platform} />
        <DiagnosticsSection value={s} onChange={save} />
      </div>
    </>
  );
}
