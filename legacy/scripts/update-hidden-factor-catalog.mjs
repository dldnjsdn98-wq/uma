import fs from 'node:fs';
const path='dist/data/factor-catalog.json',data=JSON.parse(fs.readFileSync(path)),html=fs.readFileSync('data/private/factor-research/inven-friends.html','utf8');
const names=[...html.matchAll(/<option value="(500\d+)" data-factor-type="\d+">\s*([^<]+?)\s*<\/option>/g)].map(m=>({id:Number(m[1]),name:m[2].trim()}));
const unique=[...new Map(names.map(f=>[f.id,f])).values()].sort((a,b)=>a.id-b.id);
if(unique.length!==61)throw Error('61개 특수 인자 명칭을 확인하세요: '+unique.length);
const ko='https://uma.inven.co.kr/dataninfo/friends/?vtype=pc',jp='https://wikiwiki.jp/vip_umamusu/%E5%9B%A0%E5%AD%90',survey='https://note.com/kinako__uma/n/n7cddfef7be63';
const japanese=['連戦連勝','東の雄','西の雄','旅人','全階級制覇','パーフェクトクラウン','パーフェクトティアラ','新聞屋さん','一年の計は','SSS','SMS','S2000','星に願いを','ジュエリー','お嬢様','太陽系','ノーブレーキ','ビュービュー','ピカピカ','出たとこ勝負','山娘','全天候型','企画上手','策略家','ウマ娘よ大志を抱け','大肺活量','東奔西走','想いの継ぎ手','甲斐性なし','健闘','叩き良化型','二刀流','諦めない心','信頼の証','自由自在','SMILE','リフレッシュ','バランス重視','反骨精神','ジャックポット'];
const hints={'여행자':'여러 경기장 출전과 관련된다는 유저 조사. 정확한 필요 개수는 미확정.','연전연승':'연속 출전·승리 관련으로 조사됐으나 세부 조건은 미확정.','동쪽의 영웅':'동일본 레이스 승리 관련으로 조사됐으나 필요 횟수는 미확정.','서쪽의 영웅':'서일본 레이스 승리 관련으로 조사됐으나 필요 횟수는 미확정.','S2000':'서머 2000 시리즈 해당 레이스에서 합계 3승이라는 일본 유저 조사.','SSS':'서머 스프린트 시리즈 해당 레이스에서 합계 3승이라는 일본 유저 조사.','SMS':'서머 마일 시리즈 해당 레이스에서 합계 3승이라는 일본 유저 조사.'};
const hintSkills={'시계(우) 방향 각성':'시계(우) 방향○','반시계(좌) 방향 각성':'반시계(좌) 방향○','봄 각성':'봄 우마무스메○','여름 각성':'여름 우마무스메○','가을 각성':'가을 우마무스메○','겨울 각성':'겨울 우마무스메○'};
data.entries=data.entries.filter(f=>f.category!=='히든'&&!['각성','유전자'].includes(f.category));
for(const f of unique){
 const n=Math.floor(f.id/100)%1000,category=n<=10?'유전자':n<=21?'각성':'히든';
 const row={name:f.name,category,factorId:String(f.id),nameVerified:true,verified:false,checkedAt:'2026-10-28',evidence:ko+' · 한국어명/ID 대조 + '+jp+' · 분류/효과 대조',sources:[{title:'인벤 한국어 인자 선택 목록',url:ko},{title:'일본 인자 효과 목록',url:jp}],note:'명칭·분류 확인 · 한섭 효과 수치와 발동 확률은 미검증'};
 if(category==='히든'){row.japaneseName=japanese[n-22];row.effectKind='randomStats';if(hints[f.name]){row.conditionHint=hints[f.name];row.sources.push({title:'일본 유저의 획득 조건 조사 (추정 포함)',url:survey});}}
 else if(category==='유전자'){row.effectKind='aptitude';row.aptitude=f.name.replace(' 유전자','');}
 else if(hintSkills[f.name]){row.effectKind='skillHint';row.hintSkill=hintSkills[f.name];row.conditionHint='해당 방향·계절 레이스 6승 이상이라는 일본 유저 조사.';row.sources.push({title:'일본 유저의 획득 조건 조사 (추정 포함)',url:survey});}
 else{row.effectKind='stat';row.stat=f.name.replace(' 각성','');row.conditionHint='해당 트레이닝 12회 이상 성공이라는 일본 유저 조사.';row.sources.push({title:'일본 유저의 획득 조건 조사 (추정 포함)',url:survey});}
 data.entries.push(row);
}
if(!data.entries.some(f=>f.name==='무인도 시나리오'))data.entries.push({name:'무인도 시나리오',category:'시나리오',verified:false,nameVerified:true,evidence:'사용자 제공 한섭 계승 화면',note:'표시명·시나리오 분류 확인 · 상세 효과 미검증'});
if(!data.raceNames.includes('JD 더비'))data.raceNames.push('JD 더비');
data.checkedAt='2026-10-28';data.specialFactorCounts={hidden:40,awakening:11,gene:10};
data.notes=[
 '청인자·적인자·녹인자는 백인자와 분리합니다. 각성·유전자도 히든과 별도 분류합니다.',
 '한국어 목록에서 히든 40종·각성 11종·유전자 10종을 대조했습니다. 명칭 확인과 효과·확률 검증은 별개입니다.',
 '각성은 해당 능력치 또는 스킬 힌트, 유전자는 적성, 히든은 무작위 능력치 관련 인자입니다. 수치·추첨 확률은 계산하지 않습니다.',
 '획득 조건은 일본 유저 조사이며 추정이 포함됩니다. 출처는 인자 버튼의 수정 창에서 확인할 수 있습니다.'
];
fs.writeFileSync(path,JSON.stringify(data,null,2)+'\n');
console.log(data.specialFactorCounts);
