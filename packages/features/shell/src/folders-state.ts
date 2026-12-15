/**
 * 데스크톱 폴더 위치(데이터·백업·로그)를 설정 화면 안에서 함께 쓴다.
 * 폴더 설정(DesktopSettings)과 백업 섹션(자동 백업)이 같은 값을 보게 해서, 한쪽에서 바꾸면 다른 쪽도 바로 안다.
 */
import { signal } from '@preact/signals';
import type { AppFolders, Platform } from '@uma/platform';

/** 마지막으로 읽은 폴더 위치(데스크톱에서만, 읽기 전 null) */
export const appFolders = signal<AppFolders | null>(null);

type Folders = NonNullable<Platform['folders']>;

export async function loadFolders(folders: Folders): Promise<AppFolders> {
  const f = await folders.get();
  appFolders.value = f;
  return f;
}

/** 폴더를 고르고 공유 값에 반영한다. 취소하면 null */
export async function chooseFolder(
  folders: Folders,
  kind: 'data' | 'backup',
): Promise<AppFolders | null> {
  const f = await folders.choose(kind);
  if (f) appFolders.value = f;
  return f;
}
