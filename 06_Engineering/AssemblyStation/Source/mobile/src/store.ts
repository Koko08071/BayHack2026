import {create} from 'zustand'
import {accept,simulate,type State} from './protocol'
import type {Link} from './connection'

export const params=new URLSearchParams(location.search)
export const live=location.pathname==='/display'||location.pathname.startsWith('/display/')||params.has('ws')
export const url=params.get('ws')??(location.protocol==='https:'?'wss://':'ws://')+(location.host||"localhost:8000")+'/ws' 
type Store={
  snapshot:State|null; link:Link; bad:number; replay:number; playing:boolean
  receive:(s:State)=>State|null; demo:(step:number,result?:Parameters<typeof simulate>[2])=>void
}
export const useStore=create<Store>((set,get)=>({
  snapshot:live?null:simulate(1,0),link:'连接中',bad:0,replay:0,playing:true,
  receive(next){
    const prev=get().snapshot
    const snapshot=accept(prev,next)
    if(snapshot===prev){
      if(prev?.sessionId!==next.sessionId||prev.revision!==next.revision)return null
      // On reconnect use the stored snapshot, never a conflicting duplicate.
      set({link:'已连接'})
      return prev
    }
    set({snapshot,link:'已连接',playing:true})
    return snapshot
  },
  demo(step,result){
    if(live)return
    const prev=get().snapshot
    const revision=(prev?.revision??0)+1
    if(result==='waiting'&&prev?.type==='assembly_state'){
      get().receive({...prev,revision,status:'waiting'})
    }else if(prev?.type==='assembly_state'&&prev.status==='waiting'&&result==='ready'){
      get().receive({...prev,revision,status:prev.error?'incorrect':'ready'})
    }else get().receive(simulate(step,revision,result))
  }
}))

export function paused(s:Store){
  return !s.playing||(live&&s.link!=='已连接')||
    (s.snapshot?.type==='assembly_state'&&s.snapshot.status==='waiting')
}
