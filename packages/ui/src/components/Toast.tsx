import { signal, type ReadonlySignal } from '@preact/signals';
import type { IconName } from '@uma/schema';
import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';

export type ToastTone = 'neutral' | 'success' | 'warning' | 'danger';

export interface ToastOptions {
  tone?: ToastTone;
  /** 보이는 시간(ms). 0이면 직접 닫을 때까지. 기본 3000 */
  duration?: number;
  action?: { label: string; onClick: () => void };
}

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  duration: number;
  action?: ToastOptions['action'];
}

export interface ToasterApi {
  readonly visible: ReadonlySignal<readonly ToastItem[]>;
  show(message: string, opts?: ToastOptions): number;
  success(message: string, opts?: Omit<ToastOptions, 'tone'>): number;
  error(message: string, opts?: Omit<ToastOptions, 'tone'>): number;
  dismiss(id: number): void;
  /** 마우스를 올린 동안 타이머를 멈춘다 */
  pause(id: number): void;
  resume(id: number): void;
  clear(): void;
}

/**
 * 토스트 큐. 각 토스트는 자기 타이머를 따로 가진다(현행의 "앞 타이머가 뒤 메시지를 지우는" 버그 없음).
 * 동시에 max개까지 보이고, 넘치면 기다렸다가 자리가 나면 나온다. 타이머는 보이기 시작할 때 시작한다.
 */
export function createToaster(opts: { max?: number; defaultDuration?: number } = {}): ToasterApi {
  const max = opts.max ?? 3;
  const defaultDuration = opts.defaultDuration ?? 3000;
  const visible = signal<readonly ToastItem[]>([]);
  const waiting: ToastItem[] = [];
  const timers = new Map<
    number,
    { handle: ReturnType<typeof setTimeout> | null; remaining: number; startedAt: number }
  >();
  let seq = 0;

  const startTimer = (item: ToastItem, ms: number) => {
    if (item.duration <= 0) return;
    const handle = setTimeout(() => dismiss(item.id), ms);
    timers.set(item.id, { handle, remaining: ms, startedAt: Date.now() });
  };

  const promote = () => {
    while (visible.value.length < max && waiting.length > 0) {
      const next = waiting.shift()!;
      visible.value = [...visible.value, next];
      startTimer(next, next.duration);
    }
  };

  function dismiss(id: number) {
    const t = timers.get(id);
    if (t?.handle) clearTimeout(t.handle);
    timers.delete(id);
    const wi = waiting.findIndex((w) => w.id === id);
    if (wi >= 0) waiting.splice(wi, 1);
    if (visible.value.some((v) => v.id === id)) {
      visible.value = visible.value.filter((v) => v.id !== id);
      promote();
    }
  }

  const show = (message: string, o: ToastOptions = {}) => {
    const item: ToastItem = {
      id: ++seq,
      message,
      tone: o.tone ?? 'neutral',
      duration: o.duration ?? defaultDuration,
      ...(o.action ? { action: o.action } : {}),
    };
    waiting.push(item);
    promote();
    return item.id;
  };

  return {
    visible,
    show,
    success: (m, o) => show(m, { ...o, tone: 'success' }),
    error: (m, o) => show(m, { ...o, tone: 'danger', duration: o?.duration ?? 6000 }),
    dismiss,
    pause(id) {
      const t = timers.get(id);
      if (!t?.handle) return;
      clearTimeout(t.handle);
      t.remaining = Math.max(0, t.remaining - (Date.now() - t.startedAt));
      t.handle = null;
    },
    resume(id) {
      const t = timers.get(id);
      const item = visible.value.find((v) => v.id === id);
      if (!t || t.handle || !item) return;
      startTimer(item, t.remaining);
    },
    clear() {
      for (const t of timers.values()) if (t.handle) clearTimeout(t.handle);
      timers.clear();
      waiting.length = 0;
      visible.value = [];
    },
  };
}

/** 앱 전역 토스트. 기능 코드는 `toast.show('저장했습니다')`처럼 쓴다. */
export const toast: ToasterApi = createToaster();

const TONE_ICON: Record<ToastTone, IconName | null> = {
  neutral: null,
  success: 'check',
  warning: 'warning',
  danger: 'warning',
};

/** 토스트를 그리는 자리. 앱 루트에 한 번 둔다(셸이 이미 둠). */
export function Toaster({ toaster = toast }: { toaster?: ToasterApi }) {
  return (
    <div class="uma-toaster" role="status" aria-live="polite">
      {toaster.visible.value.map((t) => {
        const icon = TONE_ICON[t.tone];
        return (
          <div
            key={t.id}
            class={`uma-toast uma-toast--${t.tone}`}
            onMouseEnter={() => toaster.pause(t.id)}
            onMouseLeave={() => toaster.resume(t.id)}
          >
            {icon && <Icon name={icon} class="uma-toast__icon" />}
            <span class="uma-toast__msg">{t.message}</span>
            {t.action && (
              <button
                type="button"
                class="uma-btn uma-btn--ghost uma-btn--sm"
                onClick={() => {
                  t.action!.onClick();
                  toaster.dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <IconButton
              icon="close"
              label="알림 닫기"
              size="sm"
              onClick={() => toaster.dismiss(t.id)}
            />
          </div>
        );
      })}
    </div>
  );
}
