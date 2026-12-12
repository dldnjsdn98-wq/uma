import { navigate } from '@uma/runtime';
import { Tabs } from '@uma/ui';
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
