import { useEffect } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate } from '@uma/runtime';
import { Button, Icon, PageHeader } from '@uma/ui';
import { catalogError, loadCatalog } from './catalog.ts';
import { JsonImport } from './JsonImport.tsx';
import { m } from './messages.ts';
import { PhotoImport } from './PhotoImport.tsx';
import { LiveImport } from './LiveImport.tsx';
import './import.css';

type Sub = '' | 'photo' | 'json' | 'live';

function Entry() {
  const items = [
    { id: 'live', icon: 'activity', label: m.entry.capture, hint: m.entry.captureHint },
    { id: 'photo', icon: 'image', label: m.entry.photo, hint: m.entry.photoHint },
    { id: 'json', icon: 'upload', label: m.entry.json, hint: m.entry.jsonHint },
  ] as const;
  return (
    <div class="import-entry" role="list" aria-label={m.entry.label}>
      {items.map((it) => (
        <div key={it.id} role="listitem" class="import-entry__cell">
          <button
            type="button"
            class="import-entry__item uma-panel uma-panel--pad"
            onClick={() => navigate(`/import/${it.id}`)}
          >
            <Icon name={it.icon} />
            <strong>{it.label}</strong>
            <span class="uma-stat__hint">{it.hint}</span>
          </button>
        </div>
      ))}
    </div>
  );
}

export default function ImportPage({ subpath }: FeaturePageProps) {
  const sub = (['photo', 'json', 'live'].includes(subpath) ? subpath : '') as Sub;
  useEffect(() => {
    void loadCatalog();
  }, []);
  const title =
    sub === 'photo'
      ? m.photo.title
      : sub === 'json'
        ? m.json.title
        : sub === 'live'
          ? m.live.title
          : m.title;
  return (
    <div class="import-page">
      <PageHeader
        title={title}
        actions={
          sub ? (
            <Button variant="ghost" icon="chevron-left" onClick={() => navigate('/import')}>
              {m.back}
            </Button>
          ) : undefined
        }
      />
      {catalogError.value && <p class="uma-field__error">{m.photo.templatesFailed}</p>}
      {sub === '' && <Entry />}
      {sub === 'photo' && <PhotoImport />}
      {sub === 'json' && <JsonImport />}
      {sub === 'live' && <LiveImport />}
    </div>
  );
}
