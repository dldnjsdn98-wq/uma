import {distanceTypeId} from './race-conditions.js';
import {specialRouteStatus} from './special-skill-routes.js';
import {isSkillBanned} from './event-rules.js';
const clean=s=>String(s).replace(/\s/g,'');
export function contextFor(event,style){return {ground_type:event.ground,distance_type:distanceTypeId(event.distance),course_distance:event.distance,track_id:(event.track||null),rotation:(event.turn||null),season:(event.season||null),weather:(event.weather||null),ground_condition:(event.condition||null),running_style:Number(style),basis_distance:event.distance%400===0?1:0};}
export function compatibility(skill,event,style){
 if(isSkillBanned(skill,event))return {valid:false,banned:true,reason:'대회 금지 스킬',matches:0};
 const ctx=contextFor(event,style);let matched=0;
 if(!skill.conditions?.length)return {valid:true,matches:0,unknown:true,reason:'조건 데이터 미확인'};
 const evaluate=expr=>!expr?[{count:0,unknown:false}]:expr.split('@').flatMap(branch=>{let ok=true,count=0,unknown=false;const terms=branch.split('&');for(const term of terms){const m=term.trim().match(/^([a-z_]+)\s*(==|!=|>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/);if(!m){unknown=true;continue;}const [,key,op,value]=m;if(ctx[key]==null){unknown=true;continue;}const a=ctx[key],b=Number(value);const pass=op==='=='?a===b:op==='!='?a!==b:op==='>='?a>=b:op==='<='?a<=b:op==='>'?a>b:a<b;if(!pass)ok=false;else count++;}return ok?[{count,unknown}]:[];});
 const groups=skill.conditionGroups||skill.conditions.map(condition=>({condition}));
 const branches=groups.flatMap(g=>evaluate(g.precondition).flatMap(a=>evaluate(g.condition).map(b=>({count:a.count+b.count,unknown:a.unknown||b.unknown}))));
 const possible=branches.length>0;matched=Math.max(0,...branches.map(b=>b.count));const unknown=!branches.some(b=>!b.unknown);
 return {valid:possible,matches:matched,unknown,reason:possible?(unknown?'정적 조건 통과 · 순위·발동·미확인 조건 확인 필요':'마장·각질 정적 조건 일치'):'마장 또는 각질 조건 불일치'};
}
export function families(skills){const map=new Map(skills.map(s=>[s.id,new Set([s.id,...s.versions,...s.parents])]));for(let pass=0;pass<4;pass++)for(const [id,set] of map)for(const v of [...set]){const other=map.get(v);if(other){for(const x of other)set.add(x);for(const x of set)other.add(x);}}return map;}
export function obtainable(deck,supports){const byId=new Map(supports.map(c=>[c.id,c]));return new Set(deck.flatMap(id=>byId.get(id)?.skills||[]));}
export function recommendationPool(cards,includeLower=false){return cards.filter(c=>Number(c.rarity)===3||(includeLower&&[1,2].includes(Number(c.rarity))));}
export function additionalCards(cards,supports,ranked,deck,runnerCharacterId,includeLower=false){
 const selected=deck.filter(Boolean).map(String),characters=supports.filter(c=>selected.includes(String(c.id))).map(c=>c.characterId);
 if(runnerCharacterId!=null)characters.push(runnerCharacterId);
 return rankCards(recommendationPool(cards,includeLower),supports,ranked,{selected,excludedCharacters:characters,covered:obtainable(selected,supports)});
}
export function overlaps(id,mainSkills,familyMap){return [...(familyMap.get(id)||[id])].some(x=>mainSkills.has(x));}
export function acquisition(skills,deck,character){
 const result=new Map();const add=(id,route)=>result.set(id,[...(result.get(id)||[]),route]);
 for(const s of skills){for(const id of deck.filter(Boolean)){if(s.hint?.includes(id))add(s.id,{kind:'hint',source:id,label:'서포트 힌트 · 확률'});if(s.event?.includes(id))add(s.id,{kind:'event',source:id,label:'서포트 이벤트 · 조건부'});}}
 for(const [key,label] of [['innate','본체 기본 · 구입 필요'],['awakening','본체 각성 · 해금/구입 필요'],['event','본체 이벤트 · 조건/한섭 적용 확인'],['unique','본체 고유'],['evolution','본체 진화 · 조건 충족 필요']])for(const id of character?.[key]||[]){const regionUnknown=['awakening','evolution','event'].includes(key)&&character[key+'RegionConfirmed']===false;add(id,{kind:key,source:character.id,regionUnknown,label:label+(regionUnknown?' · 한섭 데이터 미확인':'')});}
 return result;
}
export function compareSkills(ranked,{mainRoutes,factorRoutes,familyMap}){
 return ranked.map(s=>{const family=familyMap.get(s.id)||new Set([s.id]);const main=[...family].flatMap(id=>(mainRoutes.get(id)||[]).map(r=>({...r,skillId:id,exact:id===s.id}))),factor=factorRoutes.get(s.id)||[];
 const fixed=main.some(r=>r.exact&&!r.regionUnknown&&['innate','awakening'].includes(r.kind));
 const eligible=s.factorEligible??(s.rarity===1&&!s.inherited);
 const special=specialRouteStatus(s,{direct:factor.length>0});
 const benefit=!s.fit.valid?'대상 외 · '+s.fit.reason:!eligible?'일반 백인자 대상 아님':!factor.length?(special?.status||'인자작 획득 경로 미확인'):fixed?'본체에서 확보 가능':main.length?'본육성 경로 중복 · 보완 후보':'본육성 경로 없음 · 우선 후보';
 return {...s,mainRoutes:main,factorRoutes:factor,eligible,benefit,special,comparisonScore:s.fit.valid&&eligible&&factor.length?s.score*(fixed?.25:1):0};
 }).sort((a,b)=>b.comparisonScore-a.comparisonScore||b.score-a.score);
}
export function rankSkills(skills,{event,style,bookmarks=[],required=[],mainSkills=new Set(),familyMap}){return skills.map(s=>{const fit=compatibility(s,event,style),duplicate=overlaps(s.id,mainSkills,familyMap),must=required.includes(s.id),book=bookmarks.includes(s.id),guide=(event.recommendedByStyle?.[String(style)]||[]).some(n=>clean(n)===clean(s.name));const score=fit.valid?(must?1000:(book?60:(guide?40:5+fit.matches*8)))*(duplicate&&!must?.15:1):0;return {...s,fit,duplicate,must,book,guide,score};}).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'ko'));}
export function rankCards(cards,supports,ranked,{excludedCharacters=[],selected=[],covered=new Set()}={}){const byId=new Map(supports.map(c=>[c.id,c])),skillMap=new Map(ranked.map(s=>[s.id,s]));return cards.filter(c=>!selected.includes(String(c.id))&&!excludedCharacters.includes(byId.get(String(c.id))?.characterId)).map(c=>{const data=byId.get(String(c.id));const hits=(data?.skills||[]).map(id=>skillMap.get(id)).filter(s=>s&&s.fit.valid&&!covered.has(s.id)&&s.score>0);return {card:c,characterId:data?.characterId,hits,score:hits.reduce((n,s)=>n+s.score*(s.hint.includes(String(c.id))?1:.65),0)};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);}
export function suggestDeck(owned,all,supports,ranked,runnerCharacterId,bodySkills=new Set()){const chosen=[],characters=runnerCharacterId?[runnerCharacterId]:[],covered=new Set(bodySkills);for(let i=0;i<6;i++){const row=rankCards(i===5?all:owned,supports,ranked,{selected:chosen,excludedCharacters:characters,covered})[0];if(!row){chosen.push('');continue;}chosen.push(String(row.card.id));characters.push(row.characterId);row.hits.forEach(s=>covered.add(s.id));}return chosen;}
