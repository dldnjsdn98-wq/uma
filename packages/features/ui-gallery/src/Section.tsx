import type { ComponentChildren } from 'preact';

/** 갤러리 한 칸. data-shot은 캡처 도구가 쓴다 */
export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ComponentChildren;
}) {
  return (
    <section class="g-section" data-shot={id} aria-labelledby={`g-${id}`}>
      <h2 class="g-section__title" id={`g-${id}`}>
        {title}
      </h2>
      {children}
    </section>
  );
}
