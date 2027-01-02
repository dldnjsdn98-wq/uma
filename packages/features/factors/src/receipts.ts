/** 영수증(T11)과 주고받기: 사진을 보내고 돌아온 합성본을 임시 입력에 붙인다 */
import { intents, navigate } from '@uma/runtime';
import type { FactorIndividual } from '@uma/schema/factors';
import { toast } from '@uma/ui';
import { attachReceiptComposite, saveDraft } from './actions.ts';
import { receiptsIndividualName } from './editor.ts';
import { m } from './messages.ts';
import { deps, draftVersion } from './state.ts';

/**
 * 영수증에서 돌아온 합성본을 임시 입력에 붙인다(임시 입력 소유로 retain).
 * 앱을 다시 연 뒤 돌아오면 합성본이 경로 쿼리(`receiptComposite`)로 온다(T11).
 * 임시 입력이 보낸 개체와 다르면 붙이지 않는다(합성본은 영수증 작업에 남는다).
 */
export async function attachComposite(composite: string, sourceCount?: number): Promise<void> {
  const r = await attachReceiptComposite(deps(), composite, sourceCount);
  if (r === 'mismatch') toast.show(m.photos.receiptsMismatch);
}

/** 임시 저장한 뒤 사진을 영수증으로 보낸다. 합성본이 오면 임시 입력을 다시 연다. `keepMark`는 saveDraft와 같다 */
export async function sendToReceipts(ind: FactorIndividual, keepMark: boolean): Promise<void> {
  await saveDraft(deps(), ind, { receipts: true, keepMark });
  const images = ind.images;
  void intents
    .send('receipts.openWithImages', {
      images,
      returnTo: '/factors/draft',
      individualName: receiptsIndividualName(ind),
    })
    .then(async (r) => {
      if (r?.composite) await attachComposite(r.composite, images.length);
      draftVersion.value++;
      navigate('/factors/draft');
    })
    .catch(() => toast.error(m.photos.failed));
}
