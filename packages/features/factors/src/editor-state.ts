import { useRef, useState } from 'preact/hooks';
import type { FactorIndividual } from '@uma/schema/factors';

/** 편집 중인 개체와 '저장 안 함' 표시 */
export function useEditorState(initial: FactorIndividual, initiallyDirty: boolean) {
  const [ind, setIndState] = useState(initial);
  /** 마지막으로 반영한 값. 사진 추가·인식처럼 기다린 뒤 바꾸는 곳은 이 값 위에 고친다(그 사이 변경 보존) */
  const latest = useRef(initial);
  const [dirty, setDirty] = useState(initiallyDirty);
  const setInd = (next: FactorIndividual) => {
    latest.current = next;
    setIndState(next);
  };
  const change = (next: FactorIndividual) => {
    setInd(next);
    setDirty(true);
  };
  /**
   * 저장이 끝났음을 알린다. 저장한 값(snapshot) 뒤로 고친 것이 없으면 saved로 바꾸고 '저장 안 함'을 끈다.
   * 그 사이 고쳤으면 화면 값과 표시를 그대로 두고 false.
   */
  const markSaved = (snapshot: FactorIndividual, saved = snapshot): boolean => {
    if (latest.current !== snapshot) return false;
    setInd(saved);
    setDirty(false);
    return true;
  };
  /** 저장·임시 저장·삭제는 누른 차례로 한다(저장이 끝나기 전에 지운 개체가 되살아나지 않게) */
  const writing = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const inTurn = (run: () => Promise<void>) => {
    pending.current++;
    return (writing.current = writing.current.then(run, run).finally(() => void pending.current--));
  };
  /** 저장하거나 지우는 중인지 */
  const isWriting = () => pending.current > 0;
  /** 진행 중인 저장이 끝날 때까지 기다린다 */
  const written = () => writing.current.catch(() => undefined);
  return { ind, latest, dirty, change, markSaved, inTurn, written, isWriting };
}
export type EditorState = ReturnType<typeof useEditorState>;
