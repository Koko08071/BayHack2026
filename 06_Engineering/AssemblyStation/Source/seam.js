// Sample the *original* camera pixels, before the guide and labels are drawn.
// Coordinates of s are in the 480x270 scan. The frame is a crop at 1280x720.
function seamFeatures(s,frame){
 const {data,width:w,height:h,x:ox,y:oy}=frame
 const cx=(s.x+.5)/.375-.5-ox,cy=(s.y+.5)/.375-.5-oy
 const c=Math.cos(s.angle),t=Math.sin(s.angle)
 const length=Math.sqrt(s.n*s.ratio)/.375,depth=length/s.ratio
 const red=(a,b)=>{
  const x=Math.round(cx+c*a-t*b),y=Math.round(cy+t*a+c*b)
  if(x<0||x>=w||y<0||y>=h)return 0
  const i=(x+y*w)*4,r=data[i],g=data[i+1]
  return r>65&&r-g>42&&data[i+2]-g>13?r:0
 }
 const n=20,range=Math.ceil(.26*depth),flank=Math.max(3,depth*.051)
 const rows=[]
 for(let i=0;i<2*n;i++){
  const u=(i<n?-1:1)*(.078+.017*(i%n)),a=length*u
  const score=new Float32Array(2*range+1),broad=new Float32Array(score.length)
  for(let k=-range;k<=range;k++){
   const mid=red(a,k),lo=red(a,k-flank),hi=red(a,k+flank)
   if(!mid||!lo||!hi)continue
   const contrast=(Math.min(lo,hi)-mid)*160/Math.max(100,(lo+hi)/2)
   score[k+range]=Math.min(22,Math.max(0,contrast-1))
   broad[k+range]=Math.max(0,Math.min(32,Math.min(red(a,k-2*flank),red(a,k+2*flank))-mid))
  }
  rows.push({u,score,broad})
 }
 // A true joint crosses both lobes. Allow a perspective slope and a small
 // shift from the silhouette's centroid, but only one common line.
 let best=-1,features
 const stride=Math.max(1,Math.round(depth*.018))
 for(let off=-Math.round(depth*.17);off<=depth*.17;off+=stride){
  for(let tilt=-4;tilt<=4;tilt++){
   let left=0,right=0,near=0,wide=0,hit=0,l=0,r=0,noise=0,hard=0
   for(const {u,score,broad} of rows){
    const j=range+off+Math.round(u*depth*.053*tilt)
    if(j<1||j>=2*range)continue
    let k=j
    if(score[j-1]>score[k])k=j-1
    if(score[j+1]>score[k])k=j+1
    const a=score[k]
    if(u<0){left+=a;if(a>=4)l++}else{right+=a;if(a>=4)r++}
    near+=score[j]
    wide+=broad[k]
    const shift=Math.round(flank*1.7)
    noise+=(score[j-shift]||0)+(score[j+shift]||0)
    if(a>=9)hit++
    if(a>=21)hard++
   }
   const merit=left+right+Math.min(left,right)+near*.3-noise*.35
   if(merit>best){
    best=merit
    features=[Math.min(left,right)/n,(left+right)/(2*n),Math.min(l,r)/n,(l+r)/(2*n),
     hit/(2*n),near/(2*n),wide/(2*n),noise/(4*n),hard/(2*n),Math.abs(off)/depth,Math.abs(tilt)]
   }
  }
 }
 return features
}
function seamMatch(features,model){
 if(!features||features[2]<.25)return false
 return features.reduce((sum,x,i)=>sum+x*model.weights[i],model.bias)>=model.threshold
}
if(typeof module!=='undefined')module.exports={seamFeatures,seamMatch}
