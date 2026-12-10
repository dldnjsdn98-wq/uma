import cv2, json, base64
from pathlib import Path
orb=cv2.ORB_create(nfeatures=650, edgeThreshold=15, fastThreshold=10)
root=Path('dist'); catalog=json.loads((root/'data/catalog.json').read_text(encoding='utf8'))
out=[]
for kind in ['cards','supports']:
 for card in catalog[kind]:
  if kind=='supports' and card['rarity']!=3: continue
  import numpy as np
  im=cv2.imdecode(np.fromfile(str(root/f'assets/{kind}/{card["id"]}.png'),dtype=np.uint8),0)
  if im is None: continue
  scale=min(1,400/max(im.shape)); im=cv2.resize(im,None,fx=scale,fy=scale)
  kp,des=orb.detectAndCompute(im,None)
  if des is None: continue
  out.append(dict(kind=kind,id=str(card['id']),w=im.shape[1],h=im.shape[0],points=[[round(k.pt[0],2),round(k.pt[1],2)] for k in kp],des=base64.b64encode(des.tobytes()).decode()))
(root/'data/vision-templates.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf8')
print('Templates',len(out))
