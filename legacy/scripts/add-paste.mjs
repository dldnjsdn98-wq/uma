import fs from 'node:fs';
let p='dist/app.js',s=fs.readFileSync(p,'utf8');
s=s.replace('<input id="upload" type="file" accept="image/*" multiple>','<p><strong>Ctrl+V로 스크린샷 붙여넣기</strong> · 이미지를 복사한 뒤 이 화면에서 붙여넣으세요.</p><input id="upload" type="file" accept="image/*" multiple>');
s += `
document.addEventListener('paste',async e=>{
if(tab!=='screens')return;
const images=[...(e.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
if(!images.length)return;
e.preventDefault();
try{const stored=await read('screens')||[];await write('screens',[...stored,...images]);await screens();say(images.length+'장 붙여넣어 저장했습니다.');}catch{say('이미지를 저장하지 못했습니다. 저장 공간을 확인해주세요.');}
});
`;
fs.writeFileSync(p,s);
