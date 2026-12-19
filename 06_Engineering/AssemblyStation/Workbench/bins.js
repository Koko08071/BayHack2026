// Keep multiplicity for the camera view. The server's part -> slot map is intentionally unique.
function createBins(settleFrames=2){
 let key='',rows=[]
 return function track(frame,regions){
  const signature=JSON.stringify(regions)
  if(signature!==key){
   key=signature
   rows=regions.slice(0,4).map(()=>({parts:null,pending:null,blocked:false}))
  }
  return rows.map((row,i)=>{
   const [x,y,w,h]=regions[i]
   const overlaps=([a,b,c,d])=>a<x+w&&x<a+c&&b<y+h&&y<b+d
   const hands=frame.handRegions||[],held=frame.boxes||[]
   // A held object can cross a divider. Wait for a clear view before changing that bin.
   row.blocked=hands.some(overlaps)||held.some(box=>overlaps(box.slice(1)))||!!(frame.hands&&!hands.length&&!held.length)
   if(row.blocked||!Array.isArray(frame.inventory)){row.pending=null;row.unstable=true;return row}
   const parts=frame.inventory.filter(([,a,b])=>a>=x&&a<x+w&&b>=y&&b<y+h).map(p=>p[0]).sort()
   const next=JSON.stringify(parts)
   row.streak=row.pending===next?row.streak+1:1
   row.unstable=row.streak<settleFrames
   if(!row.unstable)row.parts=parts
   row.pending=next
   return row
  })
 }
}
// CSS object-position is measured as a percentage of the cropped-away distance.
createBins.focus=(center,extent,visible)=>visible>=extent?50:
 Math.max(0,Math.min(100,100*(center-visible/2)/(extent-visible)))
if(typeof module!=='undefined'&&module.exports)module.exports=createBins
