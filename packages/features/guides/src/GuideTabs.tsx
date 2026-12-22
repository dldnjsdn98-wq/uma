import type { ComponentChildren } from 'preact';
import { navigate } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Skeleton, Tabs } from '@uma/ui';
import { m } from './messages.ts';

export type GuideTab = 'competition' | 'scenario';

/** 공략 화면 탭: 대회 공략 / 시나리오 기믹(GDE-04). 주소로 나뉜다(#/guides/…, #/guides/scenario/…) */
export function GuideTabs({ value }: { value: GuideTab }) {
  return (
    <Tabs
      label={m.tabs.label}
      value={value}
      items={[
        { value: 'competition', label: m.tabs.competition, icon: 'trophy' },
        { value: 'scenario', label: m.tabs.scenario, icon: 'map' },
      ]}
      onChange={(v) => navigate(v === 'scenario' ? '/guides/scenario' : '/guides')}
    />
  );
}

/** 공략 화면 머리: 메뉴에 없는 화면이라(목표의 [공략에서 시작]으로 들어옴) 목표로 돌아가는 버튼을 둔다(UI/UX #17) */
export function GuidesHeader({ extra }: { extra?: ComponentChildren }) {
  return (
    <PageHeader
      title={m.title}
      extra={extra}
      actions={
        <Button variant="ghost" icon="chevron-left" onClick={() => navigate('/goal')}>
          {m.backToGoal}
        </Button>
      }
    />
  );
}

/** 데이터가 없을 때의 본문: 읽는 중이면 자리 표시, 실패했으면 [다시 시도] */
export function LoadStatus({ error, retry }: { error: unknown; retry: () => void }) {
  if (!error) return <Skeleton lines={6} />;
  return (
    <EmptyState
      icon="warning"
      title={m.loadFailed}
      action={<Button onClick={retry}>{m.retry}</Button>}
    />
  );
}
