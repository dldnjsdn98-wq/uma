import { PageHeader } from '@uma/ui';

/** 패널의 맨 위에 한 번만 쓰는 큰 문장(docs/05 4장) */
export function Headline({ children }: { children: string }) {
  return <PageHeader kind="sentence" size="sm" title={children} />;
}
