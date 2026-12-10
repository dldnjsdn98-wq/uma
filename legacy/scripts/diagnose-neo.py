import cv2,json,base64,numpy as np
from pathlib import Path
t=next(t for t in json.loads(Path('dist/data/vision-templates.json').read_text()) if t['id']=='110502' and t['kind']=='cards')
im=cv2.imdecode(np.fromfile('data/private/neo-repro.png',np.uint8),0)
ref=np.frombuffer(base64.b64decode(t['des']),np.uint8).reshape(-1,32)
for crop in [False,True]:
 img=im if not crop else im[700:1000,220:450]
 for n in [6000,12000,20000]:
  orb=cv2.ORB_create(nfeatures=n,edgeThreshold=15,fastThreshold=10);kp,des=orb.detectAndCompute(img,None)
  pairs=cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(ref,des,k=2)
  for ratio in [.72,.78]:
   good=[a for a,b in pairs if a.distance<ratio*b.distance]
   count=0
   if len(good)>=4:
    h,mask=cv2.findHomography(np.float32([t['points'][m.queryIdx] for m in good]),np.float32([kp[m.trainIdx].pt for m in good]),cv2.RANSAC,4)
    if mask is not None:count=int(mask.sum())
   print(crop,n,ratio,'matches',len(good),'inliers',count,flush=True)
for cols,rows,budget in [(2,4,1000),(3,4,750),(2,3,1500)]:
 points=[];descriptors=[]
 for y in range(rows):
  for x in range(cols):
   left=max(0,int(x*im.shape[1]/cols));top=max(0,int(y*im.shape[0]/rows))
   right=min(im.shape[1],int((x+1)*im.shape[1]/cols));bottom=min(im.shape[0],int((y+1)*im.shape[0]/rows))
   kp,des=cv2.ORB_create(nfeatures=budget,edgeThreshold=15,fastThreshold=10).detectAndCompute(im[top:bottom,left:right],None)
   if des is not None:descriptors.append(des);points.extend([(k.pt[0]+left,k.pt[1]+top) for k in kp])
 pairs=cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(ref,np.vstack(descriptors),k=2);good=[a for a,b in pairs if a.distance<.72*b.distance]
 h,mask=cv2.findHomography(np.float32([t['points'][m.queryIdx] for m in good]),np.float32([points[m.trainIdx] for m in good]),cv2.RANSAC,4) if len(good)>=4 else (None,None)
 print('TILED',cols,rows,budget,len(good),int(mask.sum()) if mask is not None else 0)
