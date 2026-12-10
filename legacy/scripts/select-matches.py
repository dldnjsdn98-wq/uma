import json
from pathlib import Path
rows=json.loads(Path('data/private/matches.json').read_text(encoding='utf8'))
ko=json.loads(Path('dist/data/ko.json').read_text(encoding='utf8'))
selected=[]
for kind,shots in [('cards',[1,2,3]),('supports',[5,6,7,8,9])]:
 for n in shots:
  print('\n',kind,'SHOT',n)
  start=140 if kind=='cards' and n==1 else 120 if kind=='cards' else 140 if n in [5,7] else 130 if n in [6,8] else 185
  step=211 if kind=='cards' else 240
  num=2 if n==3 else 7 if kind=='cards' else 6
  for r in range(num):
   line=[]
   for col in range(5):
    if n==3 and r==1 and col>=3:continue
    candidates=[x for x in rows if x['kind']==kind and x['shot']==n and int((x['x']-25)//177)==col and int((x['y']-start)//step)==r]
    candidates.sort(key=lambda x:x['matches'],reverse=True)
    if candidates:
     x=candidates[0];selected.append(dict(x,row=r,col=col))
     k=ko[kind].get(x['id'],{})
     line.append(f"{col+1}:{x['id']}({x['matches']}) {k.get('name')} {k.get('title')}")
    else:line.append(f'{col+1}:MISSING')
   print(r+1,' | '.join(line))
Path('data/private/selected-matches.json').write_text(json.dumps(selected,ensure_ascii=False,indent=2),encoding='utf8')
