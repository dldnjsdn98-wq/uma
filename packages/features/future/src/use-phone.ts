import { useEffect, useState } from 'preact/hooks';

/** 폰 폭(공용 컴포넌트·future.css의 폰 경계와 같다) */
const query = () => (typeof matchMedia === 'function' ? matchMedia('(max-width: 640px)') : null);

/** 지금 폰 폭인지. 창 크기나 방향이 바뀌면 따라 바뀐다 */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const update = () => setPhone(q.matches);
    update();
    q.addEventListener('change', update);
    return () => q.removeEventListener('change', update);
  }, []);
  return phone;
}
