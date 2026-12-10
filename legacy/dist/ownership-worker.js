/* OpenCV.js runs locally in this worker. No image uploads. */
importScripts('vendor/opencv.js');
const ready=cv.then(lib=>({lib}));
let templates;
self.onmessage=async({data})=>{
 try{
 const {lib:cv}=await ready;
 templates??=await fetch('data/vision-templates.json').then(r=>{if(!r.ok)throw Error('도감 대조 자료를 불러오지 못했습니다.');return r.json()});
 const rgba=cv.matFromImageData(data.image),gray=new cv.Mat(),kp=new cv.KeyPointVector(),des=new cv.Mat(),mask=new cv.Mat();
 cv.cvtColor(rgba,gray,cv.COLOR_RGBA2GRAY);rgba.delete();
 // Dense tall collection screenshots need more features than a small crop:
 // a fixed 6k budget was exhausted by frames/stars before some portraits.
 const featureBudget=Math.max(6000,Math.min(16000,Math.ceil(data.image.width*data.image.height/220)));
 const orb=new cv.ORB(featureBudget,1.2,8,15,0,2,cv.ORB_HARRIS_SCORE,31,10);
 orb.detectAndCompute(gray,mask,kp,des);gray.delete();mask.delete();orb.delete();
 const matcher=new cv.BFMatcher(cv.NORM_HAMMING,false),results=[];
 const list=templates.filter(t=>t.kind===data.kind);
 try{for(let i=0;i<list.length;i++){
 const t=list[i],bytes=Uint8Array.from(atob(t.des),c=>c.charCodeAt(0)),ref=cv.matFromArray(t.points.length,32,cv.CV_8U,bytes),pairs=new cv.DMatchVectorVector();
 let a=[],b=[];
 try{if(des.rows>=2){matcher.knnMatch(ref,des,pairs,2);for(let j=0;j<pairs.size();j++){const pair=pairs.get(j);if(pair.size()===2){const m=pair.get(0),n=pair.get(1);if(m.distance<.72*n.distance){a.push(...t.points[m.queryIdx]);const p=kp.get(m.trainIdx).pt;b.push(p.x,p.y)}}pair.delete();}}}finally{ref.delete();pairs.delete()}
 if(a.length>=16){let src=cv.matFromArray(a.length/2,1,cv.CV_32FC2,a),dst=cv.matFromArray(b.length/2,1,cv.CV_32FC2,b),inliers=new cv.Mat(),h;
 try{h=cv.findHomography(src,dst,cv.RANSAC,4,inliers);if(!h.empty()){
 let count=0,x=0,y=0;for(let j=0;j<inliers.rows;j++)if(inliers.data[j]){count++;x+=b[j*2];y+=b[j*2+1]}
 if(count>=8&&count/(a.length/2)>=.4){results.push({id:t.id,count,ratio:count/(a.length/2),x:x/count,y:y/count});}
 }}finally{src.delete();dst.delete();inliers.delete();h?.delete()}}
 if(i%10===0)postMessage({type:'progress',done:i,total:list.length});
 }}finally{matcher.delete();kp.delete();des.delete()}
 results.sort((a,b)=>b.count-a.count);
 // Competing templates at the same portrait position are retained as alternatives.
 const groups=[];for(const r of results){let g=groups.find(g=>Math.hypot(g[0].x-r.x,g[0].y-r.y)<35);if(g)g.push(r);else groups.push([r]);}
 postMessage({type:'done',groups});
 }catch(e){postMessage({type:'error',message:e.message||String(e)})}
};
