globalThis.InjaFriendEngine=(()=>{
const normalizeName=s=>String(s??'').normalize('NFKC').replace(/[\s·・]/g,'').replace(/◯/g,'○').toLowerCase();
const identify=(name,catalog)=>catalog.get(normalizeName(name));
const validStars=n=>Number.isInteger(n)&&n>=1&&n<=3;
const colorCategories=['청인자','적인자','녹인자'];

const decode=s=>String(s).replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|apos|#39|#\d+|#x[\da-f]+);/gi,x=>{const v=x.slice(1,-1);if(v[0]==='#'){const n=v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):Number(v.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):'�';}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'"}[v]||x;}).trim();
const sourceColors={st:'청인자',ap:'적인자','or-sk':'녹인자'};
const sourceWhite=new Set(['co-sk','ga','sc','ot-sk']);
const invenCategories={'st':'스테이터스','ap':'적성','or-sk':'고유 스킬','co-sk':'공통 스킬','ga':'경기','ot-sk':'기타 인자','sc':'시나리오'};
function recentCutoff(now=new Date()){
 const [y,m,d]=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).filter(p=>['year','month','day'].includes(p.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(p=>Number(p.value));
 const first=new Date(Date.UTC(y,m-3,1));
 const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 return `${first.getUTCFullYear()}-${String(first.getUTCMonth()+1).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`;
}
function displayedDate(body){
 const value=decode(body.match(/class="date"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'');
 const m=value.match(/^(\d{4}-\d{2}-\d{2})(?:\s+\d{2}:\d{2}(?::\d{2})?)?$/);
 if(!m)return null;
 const date=new Date(m[1]+'T00:00:00Z');return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===m[1]?m[1]:null;
}
function parseFriendHTML(html){
 if(typeof html!=='string'||html.length>25000000)throw Error('HTML은 25MB 이내로 불러오세요.');
 const records=[];
 for(const match of html.matchAll(/<section\b([^>]*\bdata-article-idx="(\d+)"[^>]*)>([\s\S]*?)<\/section>/g)){
  const body=match[3],factors=[],seen=new Set();
  for(const li of body.matchAll(/<li\b[^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/li>/g)){
   const classes=li[1].split(/\s+/);if(!classes.includes('total-view'))continue;
   const name=decode(li[2].match(/class="factor-name-text"[^>]*>([\s\S]*?)<\/span>/)?.[1]||'');
   if(!name)continue;
   const key=normalizeName(name);if(seen.has(key))throw Error('동일 인자가 중복된 목록입니다. 원본 형식을 확인하세요.');seen.add(key);
   const main=li[2].match(/aria-label="대표 (\d+)"/),total=li[2].match(/class="factor-count"[^>]*>\s*\(전체 (\d+)\)/);
   const stars=main&&Number(main[1])<=3?Number(main[1]):null;
   const totalStars=total&&Number(total[1])<=9?Number(total[1]):null;
   const sourceClass=classes.find(x=>sourceColors[x]||sourceWhite.has(x))||'';
   factors.push({name,stars,totalStars,sourceClass});
  }
  if(!factors.length)continue;
  const character=decode(body.match(/class="char"[^>]*>[\s\S]*?<img\b[^>]*alt="([^"]*)"/)?.[1]||'대표 이름 미확인');
  const g1=body.match(/class="g1-win"[^>]*>[\s\S]*?<strong>(\d+)<\/strong>/);
  const parentG1=[...body.matchAll(/class="parent-g1-record"[^>]*>[\s\S]*?<em>\s*(\d+)승\s*<\/em>/g)].map(m=>Number(m[1]));
  const supportArea=body.match(/<div class="supp">([\s\S]*?)<div class="txt">/)?.[1]||'';
  const supports=[...supportArea.matchAll(/<img\b[^>]*alt="([^"]*)"/g)].map(m=>decode(m[1]));
  records.push({id:match[2],character,factors,date:displayedDate(body),g1Wins:g1?Number(g1[1]):null,parentG1Wins:parentG1.length===2?parentG1:null,supports});
 }
 if(!records.length)throw Error('인벤 친구 목록의 인자를 찾지 못했습니다. 웹페이지 HTML 파일을 선택하세요.');
 return [...new Map(records.map(r=>[r.id,r])).values()];
}
function summarizeFriend(record,catalog,scope='main'){
 const rows=record.factors.map(f=>{const color=sourceColors[f.sourceClass];const known=identify(f.name,catalog);return {...f,category:color||(!colorCategories.includes(known?.category)?known?.category:null)||'미분류',white:sourceWhite.has(f.sourceClass)};});
 const starKey=scope==='total'?'totalStars':'stars';
 const complete=rows.every(f=>Number.isInteger(f[starKey])&&(sourceColors[f.sourceClass]||sourceWhite.has(f.sourceClass)));
 const main=rows.filter(f=>validStars(f.stars));
 const selected=rows.filter(f=>Number.isInteger(f[starKey])&&f[starKey]>0);
 const groups={};
 const sourceGroups={};
 for(const f of selected){for(const [map,key] of [[groups,f.category],[sourceGroups,f.sourceClass]]){const g=map[key]||={types:0,items:scope==='total'?null:0,stars:0};g.types++;if(g.items!==null)g.items++;g.stars+=f[starKey];}}
 const white=selected.filter(f=>f.white);
 return {record,rows,main,selected,scope,complete,groups,sourceGroups,whiteTypes:complete?white.length:null,skillTypes:complete?selected.filter(f=>f.sourceClass==='co-sk').length:null,whiteStars:complete?white.reduce((n,f)=>n+f[starKey],0):null};
}
function matchesFriend(s,{minWhite=0,minSkills=0,since='',minG1=0,g1Scope='main',character='',support='',factorFilters=[],blue='',red='',minBlueStars=0,minRedStars=0,minBlueItems=0,minRedItems=0}={}){
 if(minWhite>0&&(s.whiteTypes===null||s.whiteTypes<minWhite))return false;
 if(minSkills>0&&(s.skillTypes===null||s.skillTypes<minSkills))return false;
 if(since&&(!s.record.date||s.record.date<since))return false;
 if(minG1>0&&(s.record.g1Wins==null||s.record.g1Wins<minG1))return false;
 if(minG1>0&&g1Scope==='each'&&(!s.record.parentG1Wins||s.record.parentG1Wins.some(n=>n<minG1)))return false;
 if(character&&s.record.character!==character)return false;
 if(support&&!s.record.supports?.includes(support))return false;
 for(const filter of factorFilters){
  if(!filter.name)continue;
  const f=s.rows.find(r=>r.sourceClass===filter.sourceClass&&normalizeName(r.name)===normalizeName(filter.name));
  if(!f||!((f.stars??0)>0||(f.totalStars??0)>0))return false;
  if(filter.main>0&&(f.stars===null||f.stars<filter.main))return false;
  if(filter.total>0&&(f.totalStars===null||f.totalStars<filter.total))return false;
 }
 for(const [category,name,minStars,minItems] of [['청인자',blue,minBlueStars,minBlueItems],['적인자',red,minRedStars,minRedItems]]){
  const rows=s.main.filter(f=>f.category===category&&(!name||f.name===name));
  if((name&&!rows.length)||rows.length<minItems||rows.reduce((n,f)=>n+f.stars,0)<minStars)return false;
 }
 return true;
}

return {parseFriendHTML,summarizeFriend,matchesFriend,recentCutoff,invenCategories};
})();
