import fs from 'node:fs';
let p='dist/app.js',s=fs.readFileSync(p,'utf8');
s="import {renderReceipts,addReceiptFiles} from './receipts.js';\n"+s;
s=s.replace("else screens();","else if(tab==='receipts')renderReceipts($('#content'),say);else screens();");
s=s.replace("if(tab!=='screens')return;","if(tab!=='screens'&&tab!=='receipts')return;");
s=s.replace("e.preventDefault();\ntry{const stored=","e.preventDefault();\nif(tab==='receipts'){await addReceiptFiles(images);return;}\ntry{const stored=");
fs.writeFileSync(p,s);
let h=fs.readFileSync('dist/index.html','utf8').replace('</nav>','<button data-tab="receipts">07　인자 영수증 합치기</button></nav>');fs.writeFileSync('dist/index.html',h);
fs.appendFileSync('dist/style.css','\n.receipt-item{display:flex;gap:18px;align-items:center;padding:15px 0;border-bottom:1px solid #ddd}.receipt-item canvas{width:75px;height:auto}.receipt-item input{width:75px}@media(min-width:1100px){.tree{grid-template-columns:repeat(4,minmax(0,1fr)))}.tree>.node:first-child{grid-column:1/-1;text-align:center}.tree>.node:nth-child(2),.tree>.node:nth-child(3){grid-column:span 2}.tree>.node:not(:first-child){border-top:4px solid #abc58d}}\n'.replace('1fr)))','1fr))'));
