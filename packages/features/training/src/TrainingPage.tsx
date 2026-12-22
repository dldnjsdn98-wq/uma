import { useEffect, useState } from 'preact/hooks';
import { videoFileSource, type CaptureSourceInfo, type FrameSource } from '@uma/capture';
import { usePlatform } from '@uma/runtime';
import type { FeaturePageProps } from '@uma/schema';
import { Button, EmptyState, PageHeader, Panel, Tabs, toast } from '@uma/ui';
import { loadBase } from './data.ts';
import { DeckDialog } from './DeckDialog.tsx';
import { EventsTab } from './EventsTab.tsx';
import { GimmickCards } from './Gimmicks.tsx';
import { HelperTab } from './HelperTab.tsx';
import { HintsTab } from './HintsTab.tsx';
import { LiveBar } from './LiveBar.tsx';
import { m } from './messages.ts';
import { MyEventDialog } from './MyEventDialog.tsx';
import { MyEventsList } from './MyEvents.tsx';
import { gimmickNow, overlayState, toggleOverlay } from './overlay-state.ts';
import { ProgressTab } from './ProgressTab.tsx';
import { RecordsTab } from './RecordsTab.tsx';
import { SessionHeader } from './SessionHeader.tsx';
import { SourcePicker } from './SourcePicker.tsx';
import {
  activeId,
  closeSaveEvent,
  editDeck,
  linkParents,
  live,
  myEventDraft,
  myEvents,
  records,
  saveEventOpen,
  screenKind,
  setPlannedChoices,
  startLive,
  startSession,
  state,
  stopLive,
} from './state.ts';
import './training.css';

type Tab = 'progress' | 'hints' | 'events' | 'helper' | 'records' | 'mine';

export default function TrainingPage(_props: FeaturePageProps) {
  const [tab, setTab] = useState<Tab>('progress');
  const [deckOpen, setDeckOpen] = useState<'new' | 'edit' | null>(null);
  const { onConnect, onVideo, picker } = useCaptureSource();
  useEffect(() => void loadBase(), []);
  // 이벤트 화면이 뜨면 선택지 탭으로(사용자가 기록 탭을 보고 있지 않을 때)
  useEffect(() => {
    if (screenKind.value === 'training-event' && tab !== 'records') setTab('helper');
  }, [screenKind.value]);
  // 오버레이·버블의 [이 이벤트 저장](TRN-10): 이벤트 선택지 탭에서 대화상자를 연다
  useEffect(() => {
    if (saveEventOpen.value) setTab('helper');
  }, [saveEventOpen.value]);

  const hasSession = !!activeId.value;
  return (
    <div class="training-page">
      {/* 세션이 없을 때 [+ 육성 시작]은 빈 상태 안에 하나만 둔다(UI 점검 #24) */}
      <PageHeader
        title={m.title}
        actions={hasSession ? <HeaderActions onConnect={onConnect} /> : null}
      />
      {hasSession ? (
        <>
          <LiveBar onVideo={onVideo} />
          <SessionHeader onEditDeck={() => setDeckOpen('edit')} />
          {gimmickNow.value.length > 0 && (
            <Panel>
              <GimmickCards cards={gimmickNow.value} />
            </Panel>
          )}
          <Tabs<Tab>
            label={m.title}
            value={tab}
            onChange={setTab}
            items={[
              { value: 'progress', label: m.tabs.progress },
              { value: 'hints', label: m.tabs.hints },
              { value: 'events', label: m.tabs.events },
              { value: 'helper', label: m.tabs.helper },
              { value: 'records', label: m.tabs.records },
              { value: 'mine', label: m.tabs.mine },
            ]}
          >
            {tab === 'progress' && <ProgressTab />}
            {tab === 'hints' && <HintsTab />}
            {tab === 'events' && <EventsTab onEditDeck={() => setDeckOpen('edit')} />}
            {tab === 'helper' && <HelperTab />}
            {tab === 'records' && <RecordsTab />}
            {tab === 'mine' && <MyEventsList />}
          </Tabs>
        </>
      ) : (
        <>
          <EmptyState
            icon="activity"
            title={m.empty}
            action={
              <Button variant="primary" icon="plus" onClick={() => setDeckOpen('new')}>
                {m.start}
              </Button>
            }
          />
          {/* 기록·내 이벤트는 있을 때만(빈 상태 겹침 방지, UI 점검 #24) */}
          {records.value.length > 0 && <RecordsTab />}
          {myEvents.value.length > 0 && <MyEventsList />}
        </>
      )}
      {/* 이벤트 저장(TRN-10): 탭·분기 밖에 두어 대상 이벤트가 그대로인 동안만 열린다(넘어가면 state가 닫음) */}
      <MyEventDialog
        open={saveEventOpen.value}
        draft={myEventDraft.value}
        onClose={closeSaveEvent}
      />
      <DeckDialog
        open={deckOpen !== null}
        initial={deckOpen === 'edit' ? state.value.deck : null}
        onClose={() => setDeckOpen(null)}
        onSave={(deck, links, choices) => {
          const load = () => {
            linkParents(links);
            setPlannedChoices(choices);
          };
          if (deckOpen === 'edit') {
            editDeck(deck);
            load();
          } else void startSession(deck).then(load);
          setDeckOpen(null);
        }}
      />
      <SourcePicker {...picker} />
    </div>
  );
}

/** 게임 화면 연결: 창 고르기(플랫폼이 앱에 맡길 때) 또는 바로 시작, 녹화 영상 */
function useCaptureSource() {
  const platform = usePlatform();
  const [picking, setPicking] = useState(false);
  const connect = async (start: () => Promise<FrameSource | null>) => {
    try {
      const src = await start();
      if (src) await startLive(src);
    } catch {
      toast.error(m.live.failed);
    }
  };
  const onConnect = () => {
    if (!platform.capture) return;
    if (platform.capture.picker === 'app') setPicking(true);
    else void connect(() => platform.capture!.start());
  };
  const onVideo = async () => {
    const [file] = await platform.files.open({
      filters: [{ name: '영상', extensions: ['mp4', 'webm', 'mkv', 'mov'] }],
    });
    if (file) await connect(async () => videoFileSource(file, { fps: 2 }));
  };
  const picker = {
    open: picking,
    onClose: () => setPicking(false),
    onPick: (s: CaptureSourceInfo) => {
      setPicking(false);
      void connect(() => platform.capture!.start(s.id, { label: s.name }));
    },
  };
  return { onConnect, onVideo, picker };
}

/** 머리 단추: 게임 화면 연결·끊기, 오버레이 열기·닫기(플랫폼에 있을 때만) */
function HeaderActions({ onConnect }: { onConnect: () => void }) {
  const platform = usePlatform();
  return (
    <>
      {platform.capture &&
        (live.value ? (
          <Button icon="close" onClick={stopLive}>
            {m.disconnect}
          </Button>
        ) : (
          <Button variant="primary" icon="activity" onClick={onConnect}>
            {m.connect}
          </Button>
        ))}
      {platform.overlay && (
        <Button
          icon="external"
          variant={overlayState.value.open ? 'primary' : 'secondary'}
          onClick={() => void toggleOverlay(!overlayState.value.open)}
        >
          {overlayState.value.open ? m.overlayClose : m.overlayOpen}
        </Button>
      )}
    </>
  );
}
