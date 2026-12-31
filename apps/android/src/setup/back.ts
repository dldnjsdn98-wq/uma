/** 이만큼(ms) 기다려도 주소가 바뀌지 않으면 돌아갈 화면이 없는 것이다 */
const NO_WAY_BACK_MS = 500;

/** 폰 준비 화면을 연 화면(설정)의 주소로 돌아간다. 이동은 늦게 끝나므로, 앱을 그리기 전에 주소가 바뀌기를 기다린다 */
export function goBack(): Promise<void> {
  const from = location.hash;
  return new Promise((resolve) => {
    const moved = () => location.hash !== from && end();
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener('hashchange', moved);
      resolve();
    };
    const timer = setTimeout(end, NO_WAY_BACK_MS);
    window.addEventListener('hashchange', moved);
    history.back();
  });
}
