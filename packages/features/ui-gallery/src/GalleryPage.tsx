import { useSignal } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import {
  applyColorMode,
  Badge,
  getTheme,
  installTheme,
  PageHeader,
  Segmented,
  ThemeProvider,
  type Density,
} from '@uma/ui';
import { ControlSection, PickerSection } from './controls.tsx';
import { DataSection } from './data.tsx';
import { ColorSection, IconSection, TypeSection } from './foundation.tsx';
import { MaterialSection } from './material.tsx';
import { FeedbackSection, Overlays, useOverlayState } from './overlays.tsx';
import { CardSection, PedigreeSection, RailSection } from './signature.tsx';
import './gallery.css';

export default function GalleryPage({ query }: FeaturePageProps) {
  const density = useSignal<Density>('comfortable');
  const overlays = useOverlayState();
  const selectedRow = useSignal<string | null>('s2');

  // ?theme=dark|light: 저장하지 않고 미리 보기(캡처용)
  useLayoutEffect(() => {
    const t = query.get('theme');
    if (t === 'dark' || t === 'light') applyColorMode(t);
  }, [query.get('theme')]);
  // ?ui=turf|racecourse: 테마도 저장하지 않고 미리 본다
  useLayoutEffect(() => {
    const id = query.get('ui');
    if (id) installTheme(getTheme(id));
  }, [query.get('ui')]);

  return (
    <ThemeProvider density={density.value}>
      <PageHeader
        title="UI 갤러리"
        extra={<Badge tone="accent">개발용</Badge>}
        actions={
          <Segmented<Density>
            label="밀도"
            value={density.value}
            onChange={(d) => (density.value = d)}
            items={[
              { value: 'comfortable', label: '기본' },
              { value: 'compact', label: '조밀' },
            ]}
          />
        }
      />

      <MaterialSection />

      <div class="g-grid">
        <ColorSection />

        <TypeSection />
      </div>

      <RailSection />

      <div class="g-grid">
        <PedigreeSection />

        <CardSection />
      </div>

      <ControlSection />

      <DataSection selectedRow={selectedRow} onOpen={() => (overlays.drawer.value = true)} />

      <div class="g-grid">
        <PickerSection />

        <FeedbackSection open={overlays} />
      </div>

      <IconSection />

      <Overlays open={overlays} selectedRow={selectedRow} />
    </ThemeProvider>
  );
}
