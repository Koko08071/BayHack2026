// A missing observation is reversible. Consume one instance per recipe item only
// after the corresponding server step passes, never on a frame or a wrong pick.
function createStock(targets){
 const rows=[[],[],[],[]],deferred=[]
 let time=0
 function reset(){
  for(const row of rows)row.length=0
  deferred.length=0
 }
 function remove(item){
  for(const row of rows){
   const j=row.indexOf(item)
   if(j!==-1){row.splice(j,1);return}
  }
 }
 function observe(scans){
  const additions=[]
  ++time
  scans.forEach(({parts,blocked,unstable},i)=>{
   const row=rows[i]
   const uncertain=blocked||unstable||!parts
   for(const item of row)item.uncertain=uncertain
   if(uncertain)return
   const visible=parts.slice()
   for(const item of row){
    const index=visible.indexOf(item.kind)
    if(index!==-1){visible.splice(index,1);item.taken=false}
    else if(!item.taken){item.taken=true;item.since=time}
   }
   for(const kind of visible)additions.push({kind,i})
  })
  // A part moved to another bin is not a second copy. Reconcile all bins together.
  for(const {kind,i} of additions){
   const moved=missing(kind)
   if(moved)remove(moved)
   rows[i].push({kind,taken:false,uncertain:false})
  }
  // If the hand hid the bin at the instant of a pass, use its first settled view.
  for(let i=deferred.length-1;i>=0;i--){
   const receipt=deferred[i]
   receipt.items=receipt.items.filter(p=>rows.some(r=>r.includes(p))&&(p.uncertain||p.taken))
   const item=receipt.items.find(p=>p.taken&&!p.uncertain)
   if(item)remove(item)
   if(item||!receipt.items.length||time>receipt.until)deferred.splice(i,1)
  }
 }
 function missing(kind){
  return rows.flat().filter(p=>p.kind===kind&&p.taken).sort((a,b)=>b.since-a.since)[0]
 }
 function locations(passingStep){
  const omit=(targets[passingStep]||[]).map(missing)
  const out={}
  rows.forEach((row,i)=>{
   for(const part of row){
    if(omit.includes(part))continue
    const ids=out[part.kind]??=[]
    if(!ids.includes(i+1))ids.push(i+1)
   }
  })
  return out
 }
 function confirm(step){
  for(const kind of targets[step]||[]){
   const item=missing(kind)
   if(item)remove(item)
   else{
    const items=rows.flat().filter(p=>p.kind===kind&&p.uncertain)
    if(items.length)deferred.push({items,until:time+60})
   }
  }
 }
 return {rows,observe,locations,confirm,reset}
}
if(typeof module!=='undefined'&&module.exports)module.exports=createStock
