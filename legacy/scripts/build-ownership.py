import json
from pathlib import Path
rows=json.loads(Path('data/private/selected-matches.json').read_text(encoding='utf8'))
grid={(x['shot'],x['row'],x['col']):x for x in rows if x['kind']=='cards'}
fix={(1,0,0):'100701',(1,0,1):'101101',(1,1,0):'107702',(1,5,0):'102602',(2,3,0):'103301',(2,3,1):'101801',(2,3,2):'101802',(2,4,0):'103602',(2,6,4):'101001'}
for (shot,r,c),id in fix.items():grid[shot,r,c]=dict(kind='cards',id=id,shot=shot,row=r,col=c,verification='visual-confirmed')
cards=[grid[n,r,c]['id'] for n in [1,2,3] for r in range(2 if n==3 else 7) for c in range(3 if n==3 and r==1 else 5)]
supports=sorted(set(x['id'] for x in rows if x['kind']=='supports'))
assert len(cards)==78 and len(set(cards))==78
assert len(supports)==124
out=dict(kind='owned-from-screenshots',cards=cards,supports=supports,sourceScreenshots=list(range(1,10)),notes='Characters above unowned divider only; SSR deduplicated; R/SR assumed owned.')
Path('data/private/owned-from-screenshots.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
Path('data/private/character-review.json').write_text(json.dumps(list(grid.values()),ensure_ascii=False,indent=2),encoding='utf8')
print('Characters',len(cards),'SSR',len(supports))
