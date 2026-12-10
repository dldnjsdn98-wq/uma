import json
from pathlib import Path
p=Path('data/private/matches.json')
if p.exists():
 rows=json.loads(p.read_text())
 ko=json.loads(Path('dist/data/ko.json').read_text())
 for kind in ['cards','supports']:
  rr=[x for x in rows if x['kind']==kind]
  print(kind,len(rr))
  for shot in sorted(set(x['shot'] for x in rr)):
   print('SHOT',shot)
   for x in sorted([x for x in rr if x['shot']==shot],key=lambda r:(round(r['y']/200),r['x'])):
    k=ko[kind].get(x['id'],{})
    print(x['id'],x['matches'],x['x'],x['y'],k.get('name'),k.get('title'))
