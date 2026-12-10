import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type {
  AppFolderKind,
  AppFolders,
  Platform,
  UpdateChannel,
  UpdateStatus,
} from '@uma/platform';
import { Button, HelpIcon, ProgressBar, Segmented, Tooltip, toast } from '@uma/ui';

/**
 * 설정 > 데스크톱(T17): 자동 업데이트·채널, 데이터·백업·로그 폴더.
 * 데스크톱 플랫폼에 `folders`·`updater`가 있을 때만 그린다.
 */

function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ComponentChildren;
}) {
  return (
    <div class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {label}
        {help && <HelpIcon label={`${label} 도움말`}>{help}</HelpIcon>}
      </span>
      {children}
    </div>
  );
}

export function updateStatusText(s: UpdateStatus): string {
  switch (s.state) {
    case 'idle':
      return '확인 전';
    case 'unsupported':
      return '설치본에서만 돼요';
    case 'checking':
      return '확인 중…';
    case 'latest':
      return '최신 버전이에요';
    case 'downloading':
      return `${s.version} 내려받는 중`;
    case 'ready':
      return `${s.version} 설치 준비됨`;
    case 'error':
      return '확인하지 못했어요';
  }
}

function UpdateRows({ updater }: { updater: NonNullable<Platform['updater']> }) {
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' });
  const [channel, setChannel] = useState<UpdateChannel | null>(null);

  useEffect(() => {
    let alive = true;
    void updater.status().then((s) => alive && setStatus(s));
    void updater.getChannel().then((c) => alive && setChannel(c));
    const off = updater.onStatus(setStatus);
    return () => {
      alive = false;
      off();
    };
  }, [updater]);

  const text = updateStatusText(status);
  return (
    <>
      <Row label="업데이트">
        <span class="uma-shell-settings__value">
          {status.state === 'error' ? (
            <Tooltip content={status.message}>
              <span>{text}</span>
            </Tooltip>
          ) : (
            text
          )}
        </span>
        {status.state === 'ready' ? (
          <Button variant="primary" icon="check" onClick={() => updater.installAndRestart()}>
            다시 시작해 설치
          </Button>
        ) : (
          <Button
            loading={status.state === 'checking'}
            disabled={status.state === 'downloading'}
            onClick={() => void updater.check()}
          >
            업데이트 확인
          </Button>
        )}
      </Row>
      {status.state === 'downloading' && (
        <ProgressBar value={status.percent} label={`${status.version} 내려받기`} />
      )}
      {channel && (
        <Row label="업데이트 채널" help="베타는 새 기능을 먼저 받아요. 덜 다듬어졌을 수 있어요">
          <Segmented<UpdateChannel>
            label="업데이트 채널"
            value={channel}
            onChange={(c) => {
              setChannel(c);
              updater.setChannel(c).catch(() => toast.error('채널을 바꾸지 못했어요'));
            }}
            items={[
              { value: 'stable', label: '안정' },
              { value: 'beta', label: '베타' },
            ]}
          />
        </Row>
      )}
    </>
  );
}

function FolderRows({ folders }: { folders: NonNullable<Platform['folders']> }) {
  const [paths, setPaths] = useState<AppFolders | null>(null);

  useEffect(() => {
    let alive = true;
    void folders.get().then((f) => alive && setPaths(f));
    return () => {
      alive = false;
    };
  }, [folders]);

  if (!paths) return null;

  const open = (kind: AppFolderKind) =>
    folders.open(kind).catch(() => toast.error('폴더를 열지 못했어요'));
  const choose = (kind: 'data' | 'backup') =>
    folders
      .choose(kind)
      .then((f) => f && setPaths(f))
      .catch(() => toast.error('폴더를 바꾸지 못했어요'));

  return (
    <>
      <Row label="데이터 폴더" help="보유 목록·설정이 저장되는 곳. 바꾸면 다시 시작할 때 옮겨요">
        <span class="uma-shell-settings__value uma-shell-settings__path" title={paths.data}>
          {paths.pendingData ? `다시 시작하면 → ${paths.pendingData}` : paths.data}
        </span>
        <span class="uma-shell-settings__actions">
          <Button size="sm" icon="external" onClick={() => void open('data')}>
            열기
          </Button>
          <Button size="sm" onClick={() => void choose('data')}>
            바꾸기
          </Button>
        </span>
      </Row>
      <Row label="백업 폴더" help="자동 백업 파일을 넣을 폴더">
        <span class="uma-shell-settings__value uma-shell-settings__path" title={paths.backup ?? ''}>
          {paths.backup ?? '정하지 않음'}
        </span>
        <span class="uma-shell-settings__actions">
          {paths.backup && (
            <Button size="sm" icon="external" onClick={() => void open('backup')}>
              열기
            </Button>
          )}
          <Button size="sm" onClick={() => void choose('backup')}>
            {paths.backup ? '바꾸기' : '고르기'}
          </Button>
        </span>
      </Row>
      <Row label="로그" help="충돌·업데이트 기록. 이 PC에만 남고 밖으로 보내지 않아요">
        <Button size="sm" icon="external" onClick={() => void open('logs')}>
          열기
        </Button>
      </Row>
    </>
  );
}

export function DesktopSettings({ platform }: { platform: Platform }) {
  if (!platform.folders && !platform.updater) return null;
  return (
    <section>
      <h2 class="uma-section-title">데스크톱</h2>
      {platform.updater && <UpdateRows updater={platform.updater} />}
      {platform.folders && <FolderRows folders={platform.folders} />}
    </section>
  );
}
