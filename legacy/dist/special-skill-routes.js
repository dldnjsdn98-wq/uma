// Curated IDs, never inferred from names or the absence of support-card routes.
const aoharuSource='https://umamusume.jp/contents/game/scenario/aoharu/';
const uraSource='https://umamusumelabo.com/beginner/urafinals-update';
const routes=new Map();
for(const [id,stat] of [['210012','스피드'],['210022','스태미나'],['210032','파워'],['210042','근성'],['210052','지능']])routes.set(id,{kind:'scenario',scenario:'aoharu',label:'아오하루배 · 혼 폭발',condition:`아오하루배 ${stat} 관련 혼 폭발로 힌트 획득. 발생·선택 조건 및 한섭 세부 수치는 별도 확인.`,source:aoharuSource});
for(const [id,stat] of [['210091','스피드'],['210101','스태미나'],['210111','파워'],['210121','근성'],['210131','지능'],['210141','체력']])routes.set(id,{kind:'scenario',scenario:'ura',label:'URA · 해피 미쿠 대결',condition:`갱신된 URA에서 해피 미쿠와 ${stat} 대결에 승리하면 해당 힌트 획득. 대결 발생·승리는 보장되지 않음.`,source:uraSource});
export function specialRoute(skill){return routes.get(String(skill.id))||(skill.scenarioEvidence?.length?{kind:'scenario',scenario:null,label:'시나리오 경로 · 조건 미확인',condition:'저장된 데이터에 시나리오 획득 경로가 있으나 시나리오·조건·한섭 적용은 미확인.',source:'https://gametora.com/ko/umamusume/skills'}:null);}
// Only verified scenario-specific skills qualify. Any known card route wins,
// even when that card is not selected. Unknown scenario IDs are not proof.
export function isScenarioOnly(skill){
 return routes.has(String(skill.id))&&Array.isArray(skill.hint)&&Array.isArray(skill.event)&&skill.hint.length===0&&skill.event.length===0&&!(skill.factorRoutes?.length);
}
export function specialRouteStatus(skill,{scenario='island',direct=false}={}){
 const route=specialRoute(skill);if(!route)return null;
 const status=direct?'현재 대상·덱에 직접 경로 있음 · 이벤트 조건 확인':route.scenario===scenario?'현재 시나리오에서 조건부 직접 획득':route.scenario?'무인도 시나리오 자체 경로 아님 · 이전 세대 인자로 확보':'현재 무인도 직접 획득 여부 미확인';
 return {...route,status};
}
