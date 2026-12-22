import { useRef, useState } from 'preact/hooks';
import type { FactorIndividual } from '@uma/schema/factors';

/** 편집 중인 개체와 '저장 안 함' 표시 */
export function useEditorState(initial: FactorIndividual, initiallyDirty: boolean) {
  const [ind, setIndState] = useState(initial);
  /** 마지막으로 반영한 값. 사진 추가·인식처럼 기다린 뒤 바꾸는 곳은 이 값 위에 고친다(그 사이 변경 보존) */
  const latest = useRef(initial);
  const [dirty, setDirty] = useState(initiallyDirty);
  /** 저장된 값으로 바꾼다(저장 안 함 표시는 그대로) */
  const setInd = (next: FactorIndividual) => {
    latest.current = next;
    setIndState(next);
  };
  const change = (next: FactorIndividual) => {
    setInd(next);
    setDirty(true);
  };
  return { ind, latest, dirty, setInd, setDirty, change };
}
export type EditorState = ReturnType<typeof useEditorState>;
