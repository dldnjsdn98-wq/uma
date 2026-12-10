"""Private screenshot regression: dense collection must retain Neo Universe's features."""
import base64,json,math
from pathlib import Path
import cv2,numpy as np
im=cv2.imdecode(np.fromfile('data/private/neo-repro.png',np.uint8),0)
scale=min(1,1100/im.shape[1]);im=cv2.resize(im,None,fx=scale,fy=scale)
t=next(t for t in json.loads(Path('dist/data/vision-templates.json').read_text()) if t['kind']=='cards' and t['id']=='110502')
ref=np.frombuffer(base64.b64decode(t['des']),np.uint8).reshape(-1,32)
counts=[]
for budget in [6000,max(6000,min(16000,math.ceil(im.shape[0]*im.shape[1]/220)))]:
 kp,des=cv2.ORB_create(nfeatures=budget,edgeThreshold=15,fastThreshold=10).detectAndCompute(im,None)
 good=[a for a,b in cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(ref,des,k=2) if a.distance<.72*b.distance]
 h,mask=cv2.findHomography(np.float32([t['points'][m.queryIdx] for m in good]),np.float32([kp[m.trainIdx].pt for m in good]),cv2.RANSAC,4)
 count=int(mask.sum()) if h is not None else 0;counts.append(count)
 print('budget',budget,'matches',len(good),'inliers',count)
assert counts[0]<8 and counts[1]>=8,counts
