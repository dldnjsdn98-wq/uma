/**
 * 설정 > 한국 서버 일정 보정(DOM-08).
 * 사용자가 확인한 (일본 날짜, 한국 날짜) 쌍 1~3개로 격차 모델을 보정한다.
 * 완성된(검사를 통과한) 쌍만 저장하고, 저장하면 보유·덱·미래시의 예상일이 바로 바뀐다.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { persisted } from '@uma/runtime';
import {
  calibrationDeltas,
  MAX_CALIBRATION_PAIRS,
  validateCalibrationPairs,
  type PairError,
} from '@uma/domain/kr-release';
import { Badge, Button, Field, HelpIcon, IconButton, Input, toast } from '@uma/ui';
import { krCalibrationStore, type KrCalibrationPairInput } from './kr-calibration.ts';
import { krBaseModel, loadKrBaseModel } from './kr-model.ts';
import './kr-calibration.css';

const store = persisted(krCalibrationStore);

const m = {
  title: '한국 서버 일정 보정',
  help: '예상 날짜는 일본 날짜에 한·일 격차를 더해 계산해요. 최근 픽업이나 이벤트처럼 두 서버 날짜를 모두 아는 것을 1~3개 넣으면 그 격차로 맞춰요.',
  jp: '일본 날짜',
  kr: '한국 날짜',
  note: '메모',
  notePlaceholder: '예: 키타산 블랙 픽업',
  add: '추가',
  reset: '초기화',
  remove: '삭제',
  base: '기본 모델 사용 중',
  applied: (n: number) => `보정 ${n}개 적용 중`,
  delta: (d: number) => (d === 0 ? '기본과 같음' : `기본보다 ${d > 0 ? '+' : ''}${d}일`),
  deltaTip: '기본 모델이 이 일본 날짜에 낸 한국 예상일과의 차이',
  error: {
    date: '날짜를 확인해 주세요',
    order: '한국 날짜가 일본 날짜보다 빨라요',
    range: '격차가 너무 커요(1000일 초과)',
    duplicate: '같은 일본 날짜가 이미 있어요',
  } satisfies Record<PairError, string>,
  saveFailed: '보정을 저장하지 못했어요',
  resetDone: '기본 모델로 되돌렸어요',
};

type Draft = KrCalibrationPairInput;
const EMPTY: Draft = { jpDate: '', krDate: '', note: '' };
const complete = (d: Draft) => d.jpDate !== '' && d.krDate !== '';

export function KrCalibrationSection() {
  const saved = store.value.value.pairs;
  const [drafts, setDrafts] = useState<Draft[]>(saved);
  // 입력칸이 나타내는 저장소 내용(JSON). 저장소 값의 "내용"이 이것과 다를 때만(시작 직후 늦게 읽힘·백업 복원·초기화)
  // 입력을 저장소 값으로 다시 맞춘다. 저장 뒤 저장소가 같은 내용을 새 객체로 다시 읽어 와도(IndexedDB 알림)
  // 입력 중인 반쪽 행·오류 행은 그대로 둔다(실기기 버그: 날짜 한 칸만 고르면 행이 사라짐).
  // 그린 뒤(effect)가 아니라 그리는 중에 비교한다: effect가 늦게 돌면 그사이 넣은 행을 이전 값으로 덮어쓴다(D47).
  const content = JSON.stringify(saved);
  const synced = useRef(content);
  if (content !== synced.current) {
    synced.current = content;
    setDrafts(saved);
  }
  useEffect(() => void loadKrBaseModel(), []);

  const errors = validateCalibrationPairs(
    drafts.map((d) => ({ jpDate: d.jpDate, krDate: d.krDate })),
  );
  const model = krBaseModel.value;
  const deltas = model ? calibrationDeltas(model, drafts) : drafts.map(() => null);

  const persist = (next: Draft[]) => {
    setDrafts(next);
    const v = validateCalibrationPairs(next);
    const pairs = next
      .filter((d, i) => complete(d) && v[i] === null)
      .map((d) => ({ ...d, note: d.note.trim() }));
    synced.current = JSON.stringify(pairs);
    store.set({ pairs }).catch(() => toast.error(m.saveFailed));
  };
  const edit = (i: number, patch: Partial<Draft>) =>
    persist(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <section aria-labelledby="kr-calibration-title">
      <h2 id="kr-calibration-title" class="uma-section-title">
        {m.title}
        <HelpIcon label={`${m.title} 도움말`}>{m.help}</HelpIcon>
      </h2>
      <p class="uma-muted" data-testid="kr-calibration-status">
        {saved.length ? m.applied(saved.length) : m.base}
      </p>
      <ol class="shell-kr-cal__list" aria-label={m.title}>
        {drafts.map((d, i) => {
          const err = complete(d) ? errors[i] : null;
          const delta = deltas[i];
          return (
            <li key={i} class="shell-kr-cal__row" data-testid="kr-calibration-pair">
              <Field label={m.jp} error={err ? m.error[err] : undefined}>
                {(id) => (
                  <Input
                    id={id}
                    type="date"
                    value={d.jpDate}
                    onChange={(jpDate) => edit(i, { jpDate })}
                  />
                )}
              </Field>
              <Field label={m.kr}>
                {(id) => (
                  <Input
                    id={id}
                    type="date"
                    value={d.krDate}
                    onChange={(krDate) => edit(i, { krDate })}
                  />
                )}
              </Field>
              <Field label={m.note}>
                {(id) => (
                  <Input
                    id={id}
                    value={d.note}
                    maxLength={40}
                    placeholder={m.notePlaceholder}
                    onChange={(note) => edit(i, { note })}
                  />
                )}
              </Field>
              <span class="shell-kr-cal__delta">
                {complete(d) && !err && delta != null && (
                  <Badge title={m.deltaTip}>{m.delta(delta)}</Badge>
                )}
              </span>
              <IconButton
                icon="trash"
                label={`${m.remove} ${i + 1}`}
                onClick={() => persist(drafts.filter((_, j) => j !== i))}
              />
            </li>
          );
        })}
      </ol>
      <div class="shell-kr-cal__actions">
        <Button
          icon="plus"
          disabled={drafts.length >= MAX_CALIBRATION_PAIRS}
          onClick={() => setDrafts([...drafts, { ...EMPTY }])}
        >
          {m.add}
        </Button>
        <Button
          disabled={drafts.length === 0 && saved.length === 0}
          onClick={() => {
            persist([]);
            toast.success(m.resetDone);
          }}
        >
          {m.reset}
        </Button>
      </div>
    </section>
  );
}
