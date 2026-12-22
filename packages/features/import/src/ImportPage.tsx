import { useEffect } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate } from '@uma/runtime';
import { Button, LinkList, LinkRow, PageHeader } from '@uma/ui';
import { catalogError, loadCatalog } from './catalog.ts';
import { JsonImport } from './JsonImport.tsx';
import { m } from './messages.ts';
import { PhotoImport } from './PhotoImport.tsx';
import { LiveImport } from './LiveImport.tsx';
import './import.css';

type Sub = '' | 'photo' | 'json' | 'live';

/** 이미지가 없는 메뉴라 카드 대신 레일선 행(docs/05 5.3) */
function Entry() {
  const items = [
    { id: 'live', icon: 'screen', label: m.entry.capture, hint: m.entry.captureHint },
    { id: 'photo', icon: 'image', label: m.entry.photo, hint: m.entry.photoHint },
    { id: 'json', icon: 'import', label: m.entry.json, hint: m.entry.jsonHint },
  ] as const;
  return (
    <LinkList label={m.entry.label}>
      {items.map((it) => (
        <LinkRow key={it.id} href={`#/import/${it.id}`} icon={it.icon}>
          <strong>{it.label}</strong>
          <span class="uma-row__desc">{it.hint}</span>
        </LinkRow>
      ))}
    </LinkList>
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
