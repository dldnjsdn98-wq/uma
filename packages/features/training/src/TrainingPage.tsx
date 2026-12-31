import { useEffect, useRef, useState } from 'preact/hooks';
import { videoFileSource, type CaptureSourceInfo, type FrameSource } from '@uma/capture';
import { usePlatform } from '@uma/runtime';
import type { FeaturePageProps } from '@uma/schema';
import { Button, PageHeader, Panel, Tabs, toast } from '@uma/ui';
import { AdviceCard } from './advice/AdviceCard.tsx';
import { adviceNow, compareNow, scenarioNow } from './advice/advice-state.ts';
import { AiSettings } from './ask/AiSettings.tsx';
import { askAi, askNow, openAiSettings } from './ask/ask-state.ts';
import { AskAi } from './ask/AskAi.tsx';
import { InheritCard } from './inherit/InheritCard.tsx';
import { inheritNow } from './inherit/inherit-state.ts';
import { ConnectButtons, type ConnectActions } from './ConnectButtons.tsx';
import { ConnectPanel } from './ConnectPanel.tsx';
import { connectWith } from './connect.ts';
import { loadBase } from './data.ts';
import { DeckMatch } from './DeckMatch.tsx';
import { JoinDeck } from './JoinDeck.tsx';
import { deckWanted } from './join-deck.ts';
import { DeckDialog } from './DeckDialog.tsx';
import { EventsTab } from './EventsTab.tsx';
import { GimmickCards } from './Gimmicks.tsx';
import { LiveBar } from './LiveBar.tsx';
import { LoadNotice } from './LoadNotice.tsx';
import { m } from './messages.ts';
import { isBlank } from './model.ts';
import { MyEventDialog } from './MyEventDialog.tsx';
import { MyEventsList } from './MyEvents.tsx';
import { NowTab } from './NowTab.tsx';
import { gimmickNow, overlayState, toggleOverlay } from './overlay-state.ts';
import { ProgressTab } from './ProgressTab.tsx';
import { RecordsTab } from './RecordsTab.tsx';
import { SessionHeader } from './SessionHeader.tsx';
import { SourcePicker } from './SourcePicker.tsx';
import {
  activeId,
  closeSaveEvent,
  linkParents,
  live,
  myEventDraft,
  myEvents,
  records,
  saveEventOpen,
  screenKind,
  purposeDecided,
  reviseDeck,
  setPlannedChoices,
  setPurpose,
  guessScenario,
  setAptitudes,
  setRaceEntries,
  startSession,
  state,
  stopLive,
} from './state.ts';
import './training.css';

type Tab = 'now' | 'events' | 'progress' | 'records';

export default function TrainingPage(_props: FeaturePageProps) {
  const platform = usePlatform();
  const [tab, setTab] = useState<Tab>('now');
  const [deckOpen, setDeckOpen] = useState<'new' | 'edit' | null>(null);
  const { connect, onVideo, picker } = useCaptureSource();
  useEffect(() => void loadBase(), []);
  // 고치는 사이 새 육성으로 넘어갔다: 앞 육성의 덱과 출주표를 새 기록에 적지 않는다
  const editing = useRef<string | null>(null);
  useEffect(() => {
    if (deckOpen === 'edit' && editing.current !== null && editing.current !== activeId.value) {
      setDeckOpen(null);
      toast.error(m.deck.moved);
    }
    editing.current = deckOpen === 'edit' ? activeId.value : null;
  }, [deckOpen, activeId.value]);
  // 이벤트 화면이 뜨면 지금 탭으로(사용자가 기록 탭을 보고 있지 않을 때)
  useEffect(() => {
    if (screenKind.value === 'training-event' && tab !== 'records') setTab('now');
  }, [screenKind.value]);
  // 오버레이·버블의 [이 이벤트 저장](TRN-10): 지금 탭에서 대화상자를 연다
  useEffect(() => {
    if (saveEventOpen.value) setTab('now');
  }, [saveEventOpen.value]);

  // 버블의 [덱 고르기]
  useEffect(() => {
    if (!deckWanted.value) return;
    deckWanted.value = false;
    if (activeId.value) setDeckOpen('edit');
  }, [deckWanted.value]);

  const hasSession = !!activeId.value;
  // 시작만 하고 아직 읽거나 적은 것이 없음: 연결을 앞세운다(손으로 적기 시작하면 비킨다)
  const waiting = !!platform.capture && !live.value && !state.value.ended && isBlank(state.value);
  return (
    <div class="training-page">
      {/* 연결 단추는 한 화면에 하나만: 연결 전에는 가운데(ConnectPanel), 그 뒤에는 머리(UI 점검 #24, B4) */}
      <PageHeader
        title={m.title}
        actions={hasSession ? <HeaderActions connect={connect} connectable={!waiting} /> : null}
      />
      <LoadNotice />
      {hasSession ? (
        <>
          <LiveBar {...(waiting ? {} : { onVideo })} />
          {waiting && <ConnectPanel title={m.waiting} connect={connect} onVideo={onVideo} />}
          <SessionHeader onEditDeck={() => setDeckOpen('edit')} />
          <DeckMatch />
          <JoinDeck onEditDeck={() => setDeckOpen('edit')} />
          {inheritNow.value && (
            <Panel class="training-stack">
              <h2 class="uma-heading">{m.inherit.title}</h2>
              <InheritCard view={inheritNow.value} />
            </Panel>
          )}
          {(compareNow.value ||
            scenarioNow.value ||
            adviceNow.value.length > 0 ||
            askNow.value) && (
            <Panel class="training-stack">
              <h2 class="uma-heading">{m.advice.title}</h2>
              <AdviceCard
                items={adviceNow.value}
                compare={compareNow.value}
                scenario={scenarioNow.value}
              />
              {askNow.value && (
                <AskAi view={askNow.value} onAsk={() => void askAi()} onSettings={openAiSettings} />
              )}
            </Panel>
          )}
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
              { value: 'now', label: m.tabs.now },
              { value: 'events', label: m.tabs.events },
              { value: 'progress', label: m.tabs.progress },
              { value: 'records', label: m.tabs.records },
            ]}
          >
            {tab === 'now' && <NowTab />}
            {tab === 'events' && <EventsTab onEditDeck={() => setDeckOpen('edit')} />}
            {tab === 'progress' && <ProgressTab />}
            {tab === 'records' && (
              <div class="training-stack">
                <RecordsTab />
                <MyEventsList />
              </div>
            )}
          </Tabs>
        </>
      ) : (
        <>
          <ConnectPanel
            title={m.empty}
            connect={connect}
            onVideo={onVideo}
            onManual={() => setDeckOpen('new')}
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
        {...(deckOpen === 'edit' && {
          plan: {
            purpose: state.value.purpose,
            entries: state.value.entries,
            aptitudes: state.value.aptitudes,
            decided: purposeDecided(),
          },
        })}
        onClose={() => setDeckOpen(null)}
        onSave={(deck, links, choices, plan, guess) => {
          const load = () => {
            if (guess) guessScenario(guess);
            linkParents(links);
            setPlannedChoices(choices);
            if (plan.purpose !== undefined) setPurpose(plan.purpose, !plan.decided);
            if (plan.entries) setRaceEntries(plan.entries);
            if (plan.aptitudes) setAptitudes(deck.trainee, plan.aptitudes);
          };
          if (deckOpen === 'edit') {
            reviseDeck(deck);
            load();
          } else void startSession(deck, load);
          setDeckOpen(null);
        }}
      />
      <AiSettings />
      <SourcePicker {...picker} />
    </div>
  );
}

/** 게임 화면 연결: 창 고르기(플랫폼이 앱에 맡길 때) 또는 바로 시작, 녹화 영상 */
function useCaptureSource() {
  const platform = usePlatform();
  const [picking, setPicking] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);
  const readName = () => void platform.capture?.remembered().then(setRemembered, () => undefined);
  useEffect(readName, [platform.capture, live.value]);
  const open = async (start: () => Promise<FrameSource | null>) => {
    try {
      return await connectWith(start);
    } catch {
      toast.error(m.live.failed);
      return 'failed';
    } finally {
      // main은 창을 고른 때 이름을 바꿔 기억한다: 연결에 실패했어도 다시 읽어야 단추의 이름이 맞는다
      readName();
    }
  };
  const onConnect = async () => {
    const { capture } = platform;
    if (!capture) return;
    if (capture.picker !== 'app') return void (await open(() => capture.start()));
    if (!remembered) return setPicking(true);
    const got = await open(() => capture.start());
    if (got === 'cancelled') toast.show(m.live.windowGone, { tone: 'warning' });
    if (got === 'cancelled' || got === 'failed') setPicking(true);
  };
  const onVideo = async () => {
    const [file] = await platform.files.open({
      filters: [{ name: '영상', extensions: ['mp4', 'webm', 'mkv', 'mov'] }],
    });
    if (file) await open(async () => videoFileSource(file, { fps: 2 }));
  };
  const picker = {
    open: picking,
    onClose: () => setPicking(false),
    onPick: (s: CaptureSourceInfo) => {
      setPicking(false);
      void open(() => platform.capture!.start(s.id, { label: s.name }));
    },
  };
  const connect: ConnectActions = {
    remembered,
    onConnect: () => void onConnect(),
    onOther: () => setPicking(true),
  };
  return { connect, onVideo, picker };
}

/** 머리 단추: 게임 화면 연결·끊기, 오버레이 열기·닫기(플랫폼에 있을 때만) */
function HeaderActions({
  connect,
  connectable,
}: {
  connect: ConnectActions;
  /** 연결 전이라 가운데에 연결 단추가 있으면 false */
  connectable: boolean;
}) {
  const platform = usePlatform();
  return (
    <>
      {platform.capture &&
        (live.value ? (
          <Button icon="close" onClick={stopLive}>
            {m.disconnect}
          </Button>
        ) : (
          connectable && <ConnectButtons {...connect} />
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
