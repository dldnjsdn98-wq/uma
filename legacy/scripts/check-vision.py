import cv2,json,base64,numpy as np,time
from pathlib import Path
ts=json.loads(Path('dist/data/vision-templates.json').read_text())
expected=json.loads(Path('data/private/selected-matches.json').read_text())
for shot,kind in [(1,'cards'),(5,'supports')]:
 start=time.time();im=cv2.imdecode(np.fromfile(f'data/private/screenshots/{shot}.png',np.uint8),1)
 h,w=im.shape[:2];im=im[int(h*.06):int(h*.8)];im=cv2.resize(im,None,fx=min(1,1100/w),fy=min(1,1100/w))
 orb=cv2.ORB_create(nfeatures=max(6000,min(16000,int(np.ceil(im.shape[0]*im.shape[1]/220)))),edgeThreshold=15,fastThreshold=10);kp,des=orb.detectAndCompute(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),None);bf=cv2.BFMatcher(cv2.NORM_HAMMING);found=[]
 for t in ts:
  if t['kind']!=kind:continue
  ref=np.frombuffer(base64.b64decode(t['des']),np.uint8).reshape(-1,32);matches=bf.knnMatch(ref,des,k=2);good=[a for a,b in matches if a.distance<.72*b.distance]
  if len(good)<8:continue
  src=np.float32([t['points'][m.queryIdx] for m in good]);dst=np.float32([kp[m.trainIdx].pt for m in good]);mat,mask=cv2.findHomography(src,dst,cv2.RANSAC,4)
  if mat is not None and mask.sum()>=8 and mask.sum()/len(good)>=.4:found.append(t['id'])
 exp={r['id'] for r in expected if r['shot']==shot};got=set(found)
 print(shot,'expected',len(exp),'found',len(got),'overlap',len(got&exp),'extra',got-exp,'missing',exp-got,'seconds',round(time.time()-start,2),flush=True)

 assert exp <= got, f'Missing known matches: {exp-got}'
