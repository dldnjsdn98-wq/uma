import { useEffect, useState } from 'preact/hooks';

/** 폰 폭(공용 컴포넌트의 폰 경계와 같다) */
const PHONE_QUERY = '(max-width: 640px)';
const phoneQuery = () => (typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null);

/** 지금 폰 폭인지. 창 크기나 방향이 바뀌면 따라 바뀐다 */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => phoneQuery()?.matches ?? false);
  useEffect(() => {
    const query = phoneQuery();
    if (!query) return;
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}
