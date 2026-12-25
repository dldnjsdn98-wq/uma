import { Button, EmptyState, Skeleton } from '@uma/ui';
import { m } from './messages.ts';

/** 데이터가 없을 때의 본문: 읽는 중이면 자리 표시, 실패했으면 [다시 시도] */
export function LoadStatus({ error, retry }: { error: unknown; retry: () => void }) {
  if (!error) return <Skeleton lines={6} />;
  return (
    <EmptyState
      icon="warning"
      title={m.loadFailed}
      action={<Button onClick={retry}>{m.retry}</Button>}
    />
  );
}
