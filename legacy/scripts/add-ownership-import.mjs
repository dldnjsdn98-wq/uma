import fs from 'node:fs';
let h=fs.readFileSync('dist/index.html','utf8');h=h.replace('<button id="export">','<label class="button">보유목록 등록<input id="ownershipImport" type="file" accept="application/json" hidden></label><button id="export">');fs.writeFileSync('dist/index.html',h);
fs.appendFileSync('dist/app.js',`
$('#ownershipImport').onchange=async e=>{try{
const incoming=JSON.parse(await e.target.files[0].text());
if(incoming.kind!=='owned-from-screenshots'||!Array.isArray(incoming.cards)||!Array.isArray(incoming.supports))throw Error();
if(!incoming.cards.every(id=>catalog.cards.some(c=>String(c.id)===id))||!incoming.supports.every(id=>catalog.supports.some(c=>String(c.id)===id&&c.rarity===3)))throw Error();
state.ownedCards=[...new Set([...state.ownedCards,...incoming.cards])];
state.ownedSupports=[...new Set([...state.ownedSupports,...incoming.supports])];
await save();render();say('사진에서 확인한 보유 목록을 등록했습니다.');
}catch{say('보유 목록 파일을 확인해주세요.')}e.target.value='';};
`);
