import cv2, numpy as np, json, os
from pathlib import Path
root=Path('.')
def read(p): return cv2.imdecode(np.fromfile(str(p),np.uint8),cv2.IMREAD_COLOR)
sift=cv2.SIFT_create(nfeatures=3500,contrastThreshold=.025)
shots={}
for n in range(1,10):
 im=read(root/f'data/private/screenshots/{n}.png')
 im=cv2.resize(im,(945,2048))
 # use only visible grid, excluding nav; screenshot 3 excludes unowned
 im=im[120: (540 if n==3 else 1630 if n<9 else 1600),20:920]
 k,d=sift.detectAndCompute(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),None)
 shots[n]=(k,d)
cat=json.load(open('dist/data/catalog.json',encoding='utf-8'))
bf=cv2.FlannBasedMatcher(dict(algorithm=1,trees=4),dict(checks=32))
results=[]
for kind in ['cards','supports']:
 for idx,c in enumerate(cat[kind]):
  if kind=='supports' and c['rarity']!=3:continue
  im=read(root/f'dist/assets/{kind}/{c["id"]}.png')
  if im is None:continue
  if im.shape[0]>1000:im=cv2.resize(im,(int(im.shape[1]*1000/im.shape[0]),1000))
  k,d=sift.detectAndCompute(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),None)
  if d is None:continue
  for n in (range(1,4) if kind=='cards' else range(5,10)):
   ks,ds=shots[n]
   pairs=bf.knnMatch(d,ds,k=2)
   good=[a for a,b in pairs if a.distance<.68*b.distance]
   if len(good)<5:continue
   src=np.float32([k[m.queryIdx].pt for m in good]).reshape(-1,1,2)
   dst=np.float32([ks[m.trainIdx].pt for m in good]).reshape(-1,1,2)
   h,mask=cv2.findHomography(src,dst,cv2.RANSAC,4)
   if h is None:continue
   count=int(mask.sum())
   if count<5:continue
   pts=dst[mask.ravel().astype(bool)].reshape(-1,2)
   center=pts.mean(axis=0)
   results.append(dict(kind=kind,id=str(c['id']),shot=n,matches=count,total=len(good),x=round(float(center[0]+20),1),y=round(float(center[1]+120),1)))
  if idx%50==0:print(kind,idx,flush=True)
Path('data/private/matches.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf8')
print('DONE',len(results))

