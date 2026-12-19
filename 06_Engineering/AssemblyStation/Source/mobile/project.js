// The active assembly belongs to the server. Navigation never selects a kit.
if(location.protocol!=='file:'&&location.pathname.startsWith('/display')){

 const follow=async()=>{
  try{
   const data=await (await fetch('/api/model',{cache:'no-store'})).json()
   if(data.modelId==='plane'){
    location.replace('/display/plane'+location.search)
    return
   }

  }catch{}
  setTimeout(follow,900)
 }
 follow()
}
// One inclined reflector. Apply the optical flip before rotating the entire
// viewport for phones held sideways with system rotation locked.
;(() => {
  const query = new URLSearchParams(location.search)
  const axis = query.get('holo')
  if (query.get('clean') !== '1' || !['x','y'].includes(axis)) return
  const root = document.documentElement
  root.dataset.reflector = axis
  document.title = 'Matter · 45° 单片投影'
  // A user gesture is necessary for browser fullscreen. In projection mode
  // a tap must never expose normal controls or labels on the reflector.
  let tap
  document.addEventListener('pointerdown', e => {
    tap = e.isPrimary ? [e.clientX,e.clientY] : null
  },true)
  document.addEventListener('pointerup', e => {
    if (!tap || Math.hypot(e.clientX-tap[0],e.clientY-tap[1])>6) return
    tap = null
    if (!document.fullscreenElement && root.requestFullscreen) {
      root.requestFullscreen({navigationUI:'hide'}).catch(()=>{})
    }
  },true)
})()
