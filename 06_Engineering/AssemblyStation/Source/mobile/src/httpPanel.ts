import {bins,lightCommand,type LightCommand} from './lights'
import type {Hardware, HardwareStatus} from './hardware'

// Optional direct mode for firmware permitting cross-origin HTTP.
// For the supplied board the default is the PC worker, which needs no CORS.
export function openPanel(endpoint:URL,report:(status:HardwareStatus)=>void):Hardware {
  const base=endpoint.origin
  let stopped=false, busy=false, verified=false, pending=false
  let desired='', confirmed='', timer=0
  let controller:AbortController|undefined
  async function request(json:string){
    controller=new AbortController()
    const timeout=window.setTimeout(()=>controller?.abort(),3500)
    try{
      const r=await fetch(base+(json?'/api':'/api/state'),{
        method:json?'POST':'GET', cache:'no-store',redirect:'error',credentials:'omit',
        headers:json?{'Content-Type':'application/json'}:{},
        body:json||undefined, signal:controller.signal
      })
      if(!r.ok) throw Error()
      const data=await r.json()
      if(data.busy||data.setup||data.error||data.ip!==endpoint.hostname||
         !Array.isArray(data.groups)||data.groups.length!==4)throw Error()
      const frame=Object.fromEntries(bins.map((key,i)=>[key,data.groups[i]]))
      return JSON.stringify(lightCommand.parse(frame))
    }finally{clearTimeout(timeout)}
  }
  async function tick(){
    if(stopped)return
    if(busy){pending=true;return}
    clearTimeout(timer)
    busy=true
    try{
      if(!verified || !desired || confirmed===desired){
        const actual=await request('')
        if(stopped)return
        if(verified) confirmed=actual
        verified=true
      }
      if(desired && confirmed!==desired){
        const sent=desired
        report('发送中')
        confirmed=await request(sent)
        if(stopped)return
        if(confirmed!==sent)throw Error()
      }
      if(!stopped)report(desired?'回读一致':'已连接')
    }catch{
      verified=false
      confirmed=''
      if(!stopped)report('直连失败，建议电脑控灯')
    }finally{
      busy=false
      if(!stopped)timer=window.setTimeout(tick,pending?0:2500)
      pending=false
    }
  }
  report('连接中')
  return {
    sync(command:LightCommand|null){
      const next=command?JSON.stringify(lightCommand.parse(command)):''
      if(next===desired && timer)return
      desired=next
      if(!next)confirmed=''
      void tick()
    },
    stop(){
      stopped=true
      clearTimeout(timer)
      controller?.abort()
    }
  }
}
