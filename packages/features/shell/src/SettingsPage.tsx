import { persisted, usePlatform } from '@uma/runtime';
import { PageHeader, toast } from '@uma/ui';
import { AboutSection } from './AboutSection.tsx';
import { AndroidSettings } from './AndroidSettings.tsx';
import { BackupSection } from './BackupSection.tsx';
import { DesktopSettings } from './DesktopSettings.tsx';
import { DisplaySection } from './DisplaySection.tsx';
import { KrCalibrationSection } from './KrCalibrationSection.tsx';
import { settingsStore } from './settings.ts';

const settings = persisted(settingsStore);

export default function SettingsPage() {
  const s = settings.value.value;
  const platform = usePlatform();
  const save = (patch: Partial<typeof s>) =>
    settings
      .update((c) => ({ ...c, ...patch }))
      .catch(() => toast.error('설정을 저장하지 못했어요'));

  return (
    <>
      <PageHeader title="설정" />
      <div class="uma-shell-settings">
        <DisplaySection value={s} onChange={(patch) => void save(patch)} />
        <KrCalibrationSection />
        <DesktopSettings platform={platform} />
        <AndroidSettings platform={platform} value={s} onChange={(patch) => void save(patch)} />
        <BackupSection />
        <AboutSection platform={platform} />
      </div>
    </>
  );
}
