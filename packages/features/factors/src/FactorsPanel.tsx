import { useState } from 'preact/hooks';
import type { FactorCatalog, FactorEvaluation, FactorOrigin } from '@uma/domain/factors';
import { Button, Checkbox, Collapsible, HelpIcon, Panel, Skeleton, toast } from '@uma/ui';
import type { EditorState } from './editor-state.ts';
import { addBlank, addText, confirmAll } from './editor.ts';
import { FactorGrid } from './FactorGrid.tsx';
import { m } from './messages.ts';

/** 편집기의 인자 영역: 칩 격자, 텍스트로 추가, 전체 확인 */
export function FactorsPanel({
  editor: { ind, change },
  evaluation: ev,
  origins,
  catalog: cat,
  locked,
  onEdit,
  onConfirmSave,
}: {
  editor: EditorState;
  /** 인자 사전을 읽기 전이면 null */
  evaluation: FactorEvaluation | null;
  /** 키운 정보로 찾은 출처(없으면 표시하지 않는다) */
  origins: ReadonlyMap<string, FactorOrigin> | null;
  catalog: FactorCatalog | null;
  locked: boolean;
  onEdit: (id: string) => void;
  /** 전부 확인하고 저장하는 단추. 이미 다 확인했거나 인자가 없으면 null */
  onConfirmSave: { label: string; ready: boolean; run: () => void } | null;
}) {
  const [text, setText] = useState('');
  const addRows = () => {
    if (!cat) return;
    const r = addText(ind, text, cat);
    if (r.added) {
      change(r.individual);
      setText('');
      toast.success(m.factors.textAdded(r.added));
    }
  };

  return (
    <Panel>
      <div class="factors-stack">
        {ev ? (
          <FactorGrid
            rows={ev.rows}
            origins={origins}
            disabled={locked}
            onEdit={onEdit}
            onAdd={() => {
              const r = addBlank(ind);
              change(r.individual);
              onEdit(r.id);
            }}
          />
        ) : (
          <Skeleton lines={4} />
        )}
        <Collapsible title={m.factors.text}>
          <div class="factors-stack">
            <textarea
              class="uma-input factors-textarea"
              rows={4}
              aria-label={m.factors.text}
              placeholder={m.factors.textPlaceholder}
              value={text}
              onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
            />
            <div>
              <Button size="sm" disabled={!text.trim() || !cat} onClick={addRows}>
                {m.factors.textAdd}
              </Button>
            </div>
          </div>
        </Collapsible>
        <div class="factors-row factors-row--spread">
          <div class="factors-row">
            <Checkbox
              checked={ind.complete}
              onChange={(complete) => change({ ...ind, complete })}
              label={m.editor.complete}
              disabled={locked}
            />
            <HelpIcon>{m.editor.completeHelp}</HelpIcon>
          </div>
          <div class="factors-row">
            <Button
              variant="ghost"
              disabled={locked}
              onClick={() => {
                const r = confirmAll(ind);
                if (r.count) change(r.individual);
                toast.success(m.editor.confirmedAll(r.count));
              }}
            >
              {m.editor.confirmAll}
            </Button>
            {onConfirmSave && (
              <Button
                variant="primary"
                icon={onConfirmSave.ready ? 'check' : 'warning'}
                disabled={locked}
                onClick={onConfirmSave.run}
              >
                {onConfirmSave.label}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
