import {useRelay} from './useRelay'
import {BoardPage} from './BoardPage'
import {useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Stage} from './Stage'
import {steps,showAssembly} from './protocol'
import {bins,lightsFor} from './lights'
import {WifiSetup} from './WifiSetup'
import {useHardwareLink} from './useHardwareLink'
import {hardwareEndpoint} from './hardware'
import {useStore,live,url,params} from './store'
import {connect} from './connection'
import './style.css'

declare global {
  interface Window { trayReport?: {revision:number, board:string, channel:string} }
}
const icons={
  mark:'M2 8 12 2l10 6-10 6-10-6Zm0 5 10 6 10-6M2 18l10 6 10-6',
  flip:'M12 2v20M3 18l6-12v12H3Zm18 0L15 6v12h6Z',
  full:'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4',
  replay:'M4 10a8 8 0 1 1 1 7M4 4v6h6',pause:'M8 5v14M16 5v14',play:'M6 4v16l13-8Z',
  arrow:'M4 12h16m-6-6 6 6-6 6', close:'M6 6l12 12M6 18 18 6',
  tune:'M3 7h4m4 0h10M3 17h10m4 0h4M7 4v6m10 4v6',
  ok:'M4 12l5 5 11-11'
}
function Icon({name}:{name:keyof typeof icons}){
  return <svg width="20" height="20" viewBox="0 0 24 26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]}/></svg>
}
function App(){
  const {snapshot:state,link,playing,bad,demo}=useStore()
  const [panel,settings]=useState(params.get('setup')==='1')
  const [setup,setSetup]=useState(params.get('setup')==='1')
  const [hardware,setHardware]=useState(params.get('hardware')??'')
  const [pcField,setPcField]=useState(live?url:'')
  const [deviceField,setDeviceField]=useState(hardware)
  const relayMode=live&&!hardware&&params.get('relay')==='1'&&url==='ws://'+location.host+'/ws'
  const relay=relayMode&&!setup
  const relayStatus=useRelay(relay,state?.revision??0)
  const directStatus=useHardwareLink(setup?'':hardware)
  const hardwareStatus=relay?relayStatus:directStatus
  useEffect(()=>{
    if(!live || setup) return
    window.trayReport={revision:link==='已连接'?(state?.revision??0):0,board:hardwareStatus,
      channel:relay?'relay':hardware==='ws://'+location.host+'/sim-lights'?'sim':hardware?'real':'preview'}
    window.dispatchEvent(new Event('tray-report'))
  },[state,link,hardware,hardwareStatus,setup])
  const [configError,setConfigError]=useState('')
  function applyConnections(pc:string,device:string){
    if(relayMode&&device){setConfigError('当前使用电脑控灯，直连请退出此模式并在电脑上停用控灯');return}
    const secure=location.protocol==='https:'
    if(pc){
      try{
        const ws=new URL(pc)
        if(!/^wss?:$/.test(ws.protocol)||ws.hash||ws.username||ws.password||(secure&&ws.protocol==='ws:'))throw Error()
      }catch{setConfigError(secure?'电脑端请使用 wss:// 地址':'电脑端请使用 ws:// 或 wss:// 地址');return}
    }
    const endpoint=hardwareEndpoint(device,pc,secure)
    if(endpoint==='地址冲突'){setConfigError('请为硬件指定独立的地址或路径');return}
    if(endpoint==='地址无效'){setConfigError(secure?'灯板请使用 wss:// 地址':'请填写灯板 HTTP 局域网地址或独立 WebSocket 地址');return}
    const next=new URL(location.href)
    if(next.protocol!=='file:')next.pathname=pc?'/display':'/debug'
    for(const key of ['setup','lights','ble','service','characteristic'])next.searchParams.delete(key)
    if(pc)next.searchParams.set('ws',pc)
    else next.searchParams.delete('ws')
    if(device)next.searchParams.set('hardware',device)
    else next.searchParams.delete('hardware')
    setConfigError('')
    if(pc!==(live?url:'')){location.assign(next.href);return}
    setDeviceField(device)
    setHardware(device)
    setSetup(false)
    try{history.replaceState(null,'',next.href)}catch{ /* file: may restrict history updates */ }
  }
  const [project,projecting]=useState(params.get('clean')==='1')
  const [calibrate,calibrating]=useState(location.pathname==='/calibration')
  const [flip,orient]=useState(()=>Number(localStorage.getItem('matter-orientation'))||0)
  const [fullscreen,full]=useState(false)
  const [note,notice]=useState('')
  const blank=!showAssembly(state)
  const s=!blank&&state?.type==='assembly_state'?state:null
  const step=s?.cue?.mode==='store'?1:s?.step??(state?.type==='completed'?9:0)
  const wrong=s?.status==='incorrect',waiting=s?.status==='waiting'
  const storing=s?.cue?.mode==='store'
  const current=steps[step-1]
  const lights=panel?lightsFor(state):null
  function close(){if(setup)return;settings(false);calibrating(false);projecting(false)}
  function exitSetup(){
    setSetup(false)
    const next=new URL(location.href)
    next.searchParams.delete('setup')
    try{history.replaceState(null,'',next.href)}catch{}
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){if(e.key==='Escape')close()}
    const sync=()=>full(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange',sync)
    document.addEventListener('keydown',key)
    return ()=>{document.removeEventListener('fullscreenchange',sync);document.removeEventListener('keydown',key)}
  },[setup])
  useEffect(()=>{
    if(setup){
      if(live)useStore.setState({link:'待同步'})
      return
    }
    return live?connect(url,l=>useStore.setState({link:l}),useStore.getState().receive,
      ()=>useStore.setState(v=>({bad:v.bad+1}))):undefined
  },[setup])
  function setFlip(i:number){orient(i);localStorage.setItem('matter-orientation',String(i))}
  function restart(){useStore.setState(v=>({replay:v.replay+1,playing:true}))}
  async function screen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{notice('浏览器不支持全屏，可横屏使用净屏模式');setTimeout(()=>notice(''),3200)}
  }
  return <main className={project?'project':''} data-blank={blank?'':undefined}>
    <header>
      <div className="brand"><Icon name="mark"/>Matter<span>19507D</span></div>
      <div className="tools">
        <button className={'link '+(live&&link==='已连接'&&(!relay||relayStatus==='灯板回读与目标一致')?'green':'')} onClick={()=>settings(true)}><i/>{relay&&link==='已连接'?(relayStatus==='灯板回读与目标一致'?'灯板同步':relayStatus==='未开启'?'控灯未开':'查看灯板'):live?link:hardware?'硬件调试':'本地模拟'}</button>
        <button aria-label="连接与调试" onClick={()=>settings(true)}><Icon name="tune"/></button>
        <button aria-label="方向校准" onClick={()=>calibrating(true)}><Icon name="flip"/></button>
        <button aria-label={fullscreen?'退出全屏':'进入全屏'} onClick={screen}><Icon name="full"/></button>
        <button className="quiet" onClick={()=>projecting(true)}>净屏</button>
      </div>
    </header>
    <section className="viewport">
      <Stage flip={flip} project={project} calibrate={calibrate} toggle={()=>calibrate?close():projecting(!project)}/>
      <div className="label" hidden={blank}>
        <small>{step===9?'COMPLETE':step?'动作 '+step+' / 8   ·   工序 '+current.label:'STANDBY'}</small>
        <h1>{storing?'收好摇杆组件':s?.cue?.mode==='single'?'取 '+s.cue.box+' 号框 · '+s.cue.label:current?.title??(step===9?'拼搭完成':'等待同步')}</h1>
        <p role="status" className={wrong?'red':''}>{wrong?s?.error?.message:waiting?'请移开手，等待重新核对。':(s?.cue&&s.hint?s.hint:current?.description)??(step===9?'所有装配单元已就位。':'连接服务器后自动展示当前装配步骤。')}</p>
        {!s?.cue&&state?.hint&&<p className="hintSlot">{state.hint}</p>}
      </div>
    </section>
    <footer>
      <div className="timeline">{steps.map((item,i)=>
        <button aria-label={item.title} key={item.title} disabled={live} aria-current={step===i+1?'step':undefined} className={step>i+1?'past':''} onClick={()=>demo(i+1)}>
          {step>i+1?<Icon name="ok"/>:<b>{item.label}</b>}<span>{item.title}</span>
        </button>)}</div>
      <div className="actions">
        <button onClick={restart} aria-label="重播并复位"><Icon name="replay"/></button>
        <button onClick={()=>useStore.setState({playing:!playing})} aria-label={playing?'暂停':'播放'}><Icon name={playing?'pause':'play'}/></button>
        {!live&&<><button className="mistake" disabled={step===9} onClick={()=>demo(step,'incorrect')}>模拟错误</button>
          <button className="primary" onClick={()=>demo(step===9?1:step+1,'correct')}>{step===9?'重新开始':wrong?'纠正并继续':step===8?'完成':'下一步'}<Icon name="arrow"/></button></>}
      </div>
    </footer>
    {note&&<div className="note">{note}</div>}
    {calibrate&&<div className="calbar">{['直视','上下翻转','左右翻转','旋转 180°'].map((label,i)=>
      <button key={label} aria-pressed={flip===i} onClick={()=>setFlip(i)}>{label}</button>)}
      <button className="primary" onClick={close}>完成</button></div>}
    {panel&&<div className="shade" onClick={()=>{if(!setup)settings(false)}}>
      <aside role="dialog" aria-label="连接与调试" onClick={e=>e.stopPropagation()}>
        <div className="row"><h2>{setup?'灯板 Wi-Fi 初始化':'连接与调试'}</h2>
          <button aria-label={setup?'退出配网':'关闭'} onClick={()=>setup?exitSetup():settings(false)}><Icon name="close"/></button></div>
        {setup?<WifiSetup relay={relayMode} pc={live?url:''} hardware={hardware} cancel={exitSetup}
          apply={addr=>{setPcField(live?url:'');applyConnections(live?url:'',addr)}}/>:<>
        <button className="setup-entry" onClick={e=>{e.currentTarget.closest('aside')?.scrollTo(0,0);setConfigError('');setSetup(true)}}>
          <span><b>灯板 Wi-Fi 初始化</b><small>首次使用或更换网络</small></span><Icon name="arrow"/>
        </button>
        {relay&&<p className="hint">电脑自动控灯 · {link==='已连接'?relayStatus:'等待电脑同步'}。灯板地址在电脑控制台设置。</p>}
        <BoardPage current={live&&link!=='已连接'?null:lights}/>
        <form onSubmit={e=>{e.preventDefault();applyConnections(pcField.trim(),deviceField.trim())}} onChange={()=>setConfigError('')}>
          <div className="row endpoint"><label htmlFor="ws">电脑端 · WebSocket</label><span>{live?link:'本地模拟'}</span></div>
          <input id="ws" name="ws" value={pcField} onChange={e=>setPcField(e.target.value)} placeholder={url} autoCapitalize="none" autoComplete="off" spellCheck={false}/>
          <div className="row endpoint"><label htmlFor="hardware">手机直连 · HTTP / WS</label><span role="status">{hardwareStatus}</span></div>
          <input id="hardware" name="hardware" value={deviceField} onChange={e=>setDeviceField(e.target.value)} placeholder={relay?"已使用电脑控灯，请留空":"http://board.example/"} autoCapitalize="none" autoComplete="off" spellCheck={false}/>
          <p className="hint">{relay?'使用电脑自动控灯时，请勿同时启用手机直连。':'直连 HTTP 需要灯板允许浏览器跨域。若失败，请用电脑开启自动控灯并重新扫码。'}</p>
          {configError&&<p role="alert" className="red">{configError}</p>}
          <div className="row"><a href={location.protocol==="file:"?location.pathname:"/debug"}>仅本地模拟</a><button className="primary">应用连接</button></div>
        </form>
        <p>轻触画面切换净屏，拖动旋转，双指缩放。点击重播可恢复视角。校准方向保存在本机。</p>
        {!live&&<div className="row"><button onClick={()=>{demo(step<=8?step:1,waiting?'ready':'waiting');settings(false)}}>{waiting?'恢复识别':'模拟遮挡'}</button>
          <button onClick={()=>{demo(1);settings(false)}}>重置演示</button></div>}
        <p>{live?'电脑端 · 已忽略 '+bad+' 条无效消息':hardware?'当前使用模拟步骤':'模拟数据仅在当前页面生效'}</p>
        <section className="light-preview" aria-label="灯光指令">
          <div className="row"><b>灯光指令</b><span>{!hardware&&!relay?'仅预览':live&&link!=='已连接'?'等待电脑同步':hardwareStatus}</span></div>
          {lights?<><div className="bins">{bins.map(id=>
            <span key={id} style={lights[id].some(Boolean)?{backgroundColor:'rgb('+lights[id].join(',')+')',color:'#000'}:undefined}>{id}</span>)}</div>
            <code>{JSON.stringify(lights)}</code></>:<p>{waiting?'识别暂停，保持原灯光':'等待服务器定位零件'}</p>}
        </section>
        <pre>{JSON.stringify(state,null,2)}</pre></>}
      </aside>
    </div>}
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
