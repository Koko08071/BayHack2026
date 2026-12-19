import { useEffect, useRef, useState } from 'react'
import { renderer,loadModel } from './renderer'
import { paused,useStore,live } from './store'
import { steps,showAssembly } from './protocol'

const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v))
export function Stage({flip,project,calibrate,toggle}:{flip:number,project:boolean,calibrate:boolean,toggle:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [error,report]=useState('载入手柄…')
  const {snapshot,link}=useStore()
  const s=showAssembly(snapshot)&&snapshot?.type==='assembly_state'?snapshot:null
  const x=flip&2?-1:1,y=flip&1?-1:1
  const view=useRef({yaw:0,pitch:0,scale:1})
  const pointers=useRef(new Map<number,{x:number;y:number}>()).current
  const moved=useRef(false),changed=useRef(false)
  function distance(){
    const [a,b]=[...pointers.values()]
    return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
  }
  useEffect(()=>{
    let disposed=false,frame=0,engine:ReturnType<typeof renderer>|undefined
    let dirty=true
    const el=canvas.current!
    const restore=()=>location.reload()
    const lost=(e:Event)=>{e.preventDefault();report('正在恢复图形环境…')}
    el.addEventListener('webglcontextlost',lost)
    el.addEventListener('webglcontextrestored',restore)
    loadModel().then(bytes=>{
      if(disposed)return
      engine=renderer(el,bytes,()=>{dirty=true})
      report('')
      let last=0,elapsed=0,previous='',replay=-1,seen:typeof snapshot|undefined
      function tick(now:number){
        const st=useStore.getState(), state=st.snapshot
        const key=state===seen?previous:JSON.stringify(state?.type==='assembly_state'?
          [state.sessionId,state.step,state.status,state.animationId,state.targetParts,state.showAssembly,state.cue]:state?.type)
        seen=state
        if(key!==previous||replay!==st.replay){
          dirty=true
          if(!(state?.type==='assembly_state'&&state.status==='waiting'&&previous)){
            elapsed=0
            view.current={yaw:0,pitch:0,scale:1}
          }
          previous=key;replay=st.replay
        } else if(showAssembly(state)&&!paused(st)&&!pointers.size){elapsed+=Math.min(250,now-last)/1000;dirty=true}
        last=now
        if(dirty||pointers.size||changed.current){engine!.draw(showAssembly(state)?state:null,elapsed,view.current);dirty=false;changed.current=false}
        frame=requestAnimationFrame(tick)
      }
      frame=requestAnimationFrame(tick)
    }).catch(e=>report('载入失败 · '+e.message))
    return ()=>{
      disposed=true;cancelAnimationFrame(frame);engine?.dispose()
      el.removeEventListener('webglcontextlost',lost)
      el.removeEventListener('webglcontextrestored',restore)
    }
  },[pointers])
  const issue=s?.status==='incorrect'
  const wait=s?.status==='waiting'
  return <div className="stage" style={{transform:'scale('+x+','+y+')'}}
    onPointerDown={e=>{
      e.currentTarget.setPointerCapture(e.pointerId)
      moved.current=!!pointers.size
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    }}
    onPointerMove={e=>{
      const p=pointers.get(e.pointerId);if(!p)return
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      if(!moved.current&&Math.hypot(dx,dy)<4)return
      moved.current=true
      const d=pointers.size===2?distance():1
      p.x=e.clientX;p.y=e.clientY
      if(pointers.size===2)view.current.scale=clamp(view.current.scale*distance()/d,.4,2.4)
      else{view.current.yaw+=dx*x*.01;view.current.pitch+=dy*y*.01}
    }}
    onPointerUp={e=>{pointers.delete(e.pointerId);if(!moved.current&&!pointers.size)toggle()}}
    onLostPointerCapture={e=>pointers.delete(e.pointerId)}
    onWheel={e=>{changed.current=true;view.current.scale=clamp(view.current.scale*Math.exp(-e.deltaY*.001),.4,2.4)}}>
    <canvas ref={canvas} data-cue={s?.cue?.mode} data-part={s?.cue?.kind} data-side={s?.cue?.side} aria-label="19507D 三维装配演示"/>
    {error&&<div className="loading">{error}</div>}
    {project&&live&&link!=='已连接'?<div className="alert">{link}</div>:project&&(issue||wait)&&<div className={'alert '+(issue?'red':'')}>{issue?s.error?.message:'请移开手，等待核对'}</div>}
    {calibrate&&<div className="guide"><div>↑ 上<br/><strong>L 左</strong>　　 R 右<br/>下 ↓</div></div>}
    <span className="sr">{s&&steps[s.step-1].title}</span>
  </div>
}
