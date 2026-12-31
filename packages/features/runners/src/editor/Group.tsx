import type { ComponentChildren } from 'preact';

/** 입력 묶음: 제목과 그 아래 칸. id는 화면에 하나뿐이어야 한다 */
export function Group({
  id,
  title,
  extra,
  children,
}: {
  id: string;
  title: string;
  /** 제목 옆 도움말 */
  extra?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <div role="group" aria-labelledby={`runners-${id}`} class="runners-section">
      <div class="runners-row">
        <h3 id={`runners-${id}`} class="uma-section-title">
          {title}
        </h3>
        {extra}
      </div>
      {children}
    </div>
  );
}
