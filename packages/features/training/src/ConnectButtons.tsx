import { Button } from '@uma/ui';
import { connecting } from './connect.ts';
import { m } from './messages.ts';

export interface ConnectActions {
  /** 기억한 창의 이름(데스크톱). 없으면 null */
  remembered: string | null;
  onConnect: () => void;
  /** 창 고르기를 연다 */
  onOther: () => void;
}

/** 게임 화면 연결. 전에 고른 창이 있으면 바로 연결하고 [다른 창]을 옆에 둔다(가져오기와 같다) */
export function ConnectButtons({ remembered, onConnect, onOther }: ConnectActions) {
  return (
    <>
      <Button variant="primary" icon="screen" loading={connecting.value} onClick={onConnect}>
        {remembered ? m.connectRemembered(remembered) : m.connect}
      </Button>
      {remembered && (
        <Button variant="ghost" disabled={connecting.value} onClick={onOther}>
          {m.otherWindow}
        </Button>
      )}
    </>
  );
}
