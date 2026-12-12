/**
 * 설정 > 한·일 격차 보정(DOM-08).
 * 한국 날짜가 확인된 콘텐츠의 (일본 날짜, 한국 날짜) 쌍을 넣으면 한국 예상일 계산이 그 쌍에 맞춰진다.
 */
import { useEffect, useState } from 'preact/hooks';
import { createDataClient, diffDays, fetchFromBaseUrl, makeKrEstimator } from '@uma/data';
import type { KrJpOffsetModel } from '@uma/schema/data';
import { DATA_BASE, todayKst } from '@uma/runtime';
import { Button, Field, HelpIcon, IconButton, Input } from '@uma/ui';
import { KR_JP_PAIRS_MAX, upsertKrJpPair, type KrJpPair } from './settings.ts';
import './krjp.css';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const loadKrJpModel = (): Promise<KrJpOffsetModel> =>
  createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }).load('krJpOffset');

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function KrJpSection({
  pairs,
  onChange,
  loadModel = loadKrJpModel,
}: {
  pairs: readonly KrJpPair[];
  onChange: (next: KrJpPair[]) => void;
  /** 테스트에서 바꿔 넣는다 */
  loadModel?: () => Promise<KrJpOffsetModel>;
}) {
  const [model, setModel] = useState<KrJpOffsetModel | null>(null);
  const [jp, setJp] = useState('');
  const [kr, setKr] = useState('');

  useEffect(() => {
    let alive = true;
    loadModel()
      .then((m) => alive && setModel(m))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [loadModel]);

  const today = todayKst.value;
  const gap = model ? diffDays(makeKrEstimator(model, { userAnchors: pairs })(today), today) : null;
  const valid = DATE_RE.test(jp) && DATE_RE.test(kr);
  const backwards = valid && kr < jp;
  const full = pairs.length >= KR_JP_PAIRS_MAX && !pairs.some((p) => p.jpDate === jp);

  const add = () => {
    onChange(upsertKrJpPair(pairs, { jpDate: jp, krDate: kr }));
    setJp('');
    setKr('');
  };

  return (
    <section>
      <h2 class="uma-section-title">한·일 격차</h2>
      <div class="uma-shell-settings__row">
        <span class="uma-shell-settings__label">
          지금 격차
          <HelpIcon label="지금 격차 도움말">
            일본 날짜로 한국 예상일을 셀 때 쓰는 차이예요. 한국 날짜가 확인된 콘텐츠의 날짜 쌍을
            넣으면 예상일이 그 쌍에 맞춰져요. 열려 있던 목록은 다시 열면 바뀌어요.
          </HelpIcon>
        </span>
        <span class="uma-shell-settings__value uma-num" data-testid="krjp-gap">
          {gap === null ? '—' : `${gap}일`}
        </span>
      </div>
      {pairs.length > 0 && (
        <ul class="shell-krjp__list" aria-label="격차 보정 날짜 쌍">
          {pairs.map((p) => (
            <li key={p.jpDate} class="uma-shell-settings__row">
              <span class="uma-num">
                일본 {p.jpDate} → 한국 {p.krDate}
              </span>
              <span class="uma-shell-settings__actions">
                <span class="uma-shell-settings__value uma-num">
                  {signed(diffDays(p.krDate, p.jpDate))}일
                </span>
                <IconButton
                  icon="trash"
                  size="sm"
                  label={`${p.jpDate} 날짜 쌍 지우기`}
                  onClick={() => onChange(pairs.filter((x) => x.jpDate !== p.jpDate))}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div class="uma-shell-settings__row shell-krjp__add">
        <Field label="일본 날짜">
          {(id) => <Input id={id} type="date" value={jp} onChange={setJp} />}
        </Field>
        <Field label="한국 날짜" error={backwards ? '한국 날짜가 일본 날짜보다 빨라요' : undefined}>
          {(id) => <Input id={id} type="date" value={kr} onChange={setKr} />}
        </Field>
        <Button icon="plus" size="sm" disabled={!valid || backwards || full} onClick={add}>
          날짜 쌍 추가
        </Button>
      </div>
    </section>
  );
}
