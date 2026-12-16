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
    { id: 'json', icon: 'import', label: m.entry.json, hint: m.entry.jsonHint },
  ] as const;
  // 이미지가 없는 메뉴라 카드 대신 레일선 행(docs/05 5.3). 행 전체가 버튼
  return (
    <ul class="import-entry uma-rows" aria-label={m.entry.label}>
      {items.map((it) => (
        <li key={it.id} class="uma-row">
          <button
            type="button"
            class="import-entry__item uma-row--action"
            onClick={() => navigate(`/import/${it.id}`)}
          >
            <Icon name={it.icon} />
            <span class="import-entry__text">
              <strong>{it.label}</strong>
              <span class="uma-row__desc">{it.hint}</span>
            </span>
            <Icon name="chevron-right" />
          </button>
        </li>
      ))}
    </ul>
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
          // 숨김 화면이라 메뉴로 돌아갈 길이 없다: 첫 화면은 보유로, 하위 화면은 가져오기로
          sub ? (
            <Button variant="ghost" icon="chevron-left" onClick={() => navigate('/import')}>
              {m.back}
            </Button>
          ) : (
            <Button variant="ghost" icon="chevron-left" onClick={() => navigate('/collection')}>
              {m.backToCollection}
            </Button>
          )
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
