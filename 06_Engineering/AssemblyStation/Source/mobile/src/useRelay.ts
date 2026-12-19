import {useEffect,useState} from 'react'

export function useRelay(enabled:boolean,revision:number){
  const [status,setStatus]=useState('等待回读')
  useEffect(()=>{
    if(!enabled)return
    setStatus('等待回读')
    let done=false,timer=0
    const controller=new AbortController()
    async function poll(){
      try{
        const r=await fetch('/light-status',{cache:'no-store',signal:controller.signal})
        if(!r.ok)throw Error()
        const p=await r.json()
        if(!done)setStatus(!p.Active?'未开启':p.Revision===revision?p.Message:'等待回读')
      }catch{if(!done)setStatus('暂无回读')}
      if(!done)timer=window.setTimeout(poll,1200)
    }
    void poll()
    return ()=>{done=true;clearTimeout(timer);controller.abort()}
  },[enabled,revision])
  return status
}
