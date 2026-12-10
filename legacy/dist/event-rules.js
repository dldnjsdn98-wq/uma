export const normalizeRuleSkill=name=>String(name??'').normalize('NFKC').replace(/[\s·・･]/g,'').toLowerCase();
export function applyEventOverrides(event,overrides){return overrides?{...event,...overrides,banned:event.banned,banPolicy:event.banPolicy}:event;}
export function isSkillBanned(skill,event){
 const key=normalizeRuleSkill(skill.name);if(!(event.banned||[]).some(n=>normalizeRuleSkill(n)===key))return false;
 const policy=event.banPolicy;
 if(policy?.exemptOriginalUniqueAndEvolution&&!skill.inherited&&[3,4,5,6].includes(Number(skill.rarity)))return false;
 if(policy?.inheritedOnly?.some(n=>normalizeRuleSkill(n)===key))return skill.inherited===true;
 return true;
}
