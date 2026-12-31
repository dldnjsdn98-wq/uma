export const REROLL_PATH = '/factors/reroll';
/** `/factors/<subpath>`가 재획득 화면이면 묶음 id(목록은 ''), 아니면 null */
export const rerollIdOf = (subpath: string): string | null =>
  subpath === 'reroll' ? '' : subpath.startsWith('reroll/') ? subpath.slice(7) : null;
