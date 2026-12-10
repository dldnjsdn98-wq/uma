/** 인벤 code ↔ 카탈로그(카드·서포트·스킬) 대조(순수 함수). collect 리포트와 build 플래그가 같이 쓴다. */

export type OwnerStatus = 'match' | 'nameMismatch' | 'unknownId';

/** 비교용 이름: 공백·문장부호·괄호 제거, 소문자 */
export const nameKey = (s: string): string =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\[\]()［］【】「」『』〈〉<>·・.,!?！？~〜～'"‘’“”♪☆★♡♥…:：\-]/g, '');

export interface CatalogEntry {
  id: string;
  /** 한국어 이름(미번역이면 null) */
  name: string | null;
  title: string | null;
}

/** 인벤 표시 이름("[칭호] 이름")과 카탈로그 항목 비교 */
export function checkOwner(invenName: string, entry: CatalogEntry | undefined): OwnerStatus {
  if (!entry) return 'unknownId';
  const inv = nameKey(invenName);
  if (!entry.name) return 'nameMismatch';
  const candidates = [`${entry.title ?? ''}${entry.name}`, entry.name];
  return candidates.some((c) => nameKey(c) === inv) ? 'match' : 'nameMismatch';
}

export interface SkillRef {
  skillId: string;
  nameKo: string;
}

export type SkillStatus = 'match' | 'nameMismatch' | 'unknownId';

export function checkSkill(ref: SkillRef, names: Map<string, string>): SkillStatus {
  const name = names.get(ref.skillId);
  if (name === undefined) return 'unknownId';
  return nameKey(name) === nameKey(ref.nameKo) ? 'match' : 'nameMismatch';
}
