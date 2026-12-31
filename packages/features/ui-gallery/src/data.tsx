import { useSignal, type Signal } from '@preact/signals';
import { Badge, Chart, Pagination, Stat, StatRow, Table, Tabs } from '@uma/ui';
import { Section } from './Section.tsx';

export const SKILLS = [
  { id: 's1', name: '코너 회복', grade: '필수', pt: 170, score: 92 },
  { id: 's2', name: '직선 가속', grade: '권장', pt: 160, score: 81 },
  { id: 's3', name: '선두의 경치', grade: '권장', pt: 180, score: 77 },
  { id: 's4', name: '앞을 노려라', grade: '선택', pt: 120, score: 54 },
  { id: 's5', name: '지구력 강화', grade: '선택', pt: 110, score: 41 },
];

/** 표, 숫자, 그래프. 행을 누르면 상세 드로어를 연다 */
export function DataSection({
  selectedRow,
  onOpen,
}: {
  selectedRow: Signal<string | null>;
  onOpen: () => void;
}) {
  const tab = useSignal('runners');
  const page = useSignal(3);
  return (
    <Section id="data" title="표, 숫자, 그래프">
      <StatRow>
        <Stat
          label="목표 점수"
          value="87"
          unit="점"
          accent
          help="목표 레이스 기준 상위 스킬 충족도"
        />
        <Stat label="남는 Pt" value="1,240" unit="Pt" />
        <Stat label="보유" value="124" unit="/ 210" hint="SSR 58" />
      </StatRow>
      <Tabs
        label="표 종류"
        value={tab.value}
        onChange={(v) => (tab.value = v)}
        items={[
          { value: 'runners', label: '스킬 후보', icon: 'book' },
          { value: 'chart', label: '그래프', icon: 'activity' },
        ]}
      >
        {tab.value === 'runners' ? (
          <>
            <Table
              caption="스킬 후보"
              rows={SKILLS}
              rowKey={(r) => r.id}
              selectedKey={selectedRow.value}
              onRowClick={(r) => {
                selectedRow.value = r.id;
                onOpen();
              }}
              initialSort={{ key: 'score', dir: 'desc' }}
              columns={[
                { key: 'name', header: '스킬', sortValue: (r) => r.name },
                {
                  key: 'grade',
                  header: '등급',
                  // 폰에서는 스킬 이름 아래 둘째 줄로 접는다
                  phone: { under: 'name' },
                  cell: (r) => (
                    <Badge tone={r.grade === '필수' ? 'accent' : 'neutral'}>{r.grade}</Badge>
                  ),
                },
                {
                  key: 'pt',
                  header: 'Pt',
                  numeric: true,
                  sortValue: (r) => r.pt,
                  phone: 'hide',
                },
                { key: 'score', header: '점수', numeric: true, sortValue: (r) => r.score },
              ]}
            />
            <div style={{ marginTop: '16px' }}>
              <Pagination page={page.value} pageCount={12} onChange={(p) => (page.value = p)} />
            </div>
          </>
        ) : (
          <Chart
            label="쥬얼 잔액 추이: 4주차 최저 1,200"
            labels={['1주', '2주', '3주', '4주', '5주', '6주', '7주', '8주']}
            series={[
              { name: '예상 잔액', data: [5200, 4100, 2600, 1200, 2400, 3500, 4300, 5100] },
              { name: '필요량', data: [3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000] },
            ]}
            baseline={{ value: 3000, label: '천장 1회' }}
          />
        )}
      </Tabs>
    </Section>
  );
}
