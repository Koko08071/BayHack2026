import { message, type State } from './protocol'
export type Link = '连接中'|'待同步'|'已连接'|'重连中'|'地址无效'
export function connect(url:string, status:(link:Link)=>void, receive:(next:State)=>State|null, invalid:()=>void) {
  let stopped=false, socket:WebSocket|undefined, retry=0
  let timer:number, heartbeat:number
  function start(){
    status('连接中')
    let ws:WebSocket
    try {
      if(!/^wss?:\/\//i.test(url))throw Error()
      socket=ws=new WebSocket(url)
    } catch { status('地址无效'); return }
    let lastSeen=Date.now()
    const send=(type:string)=>ws.send(JSON.stringify({type,protocolVersion:2,modelId:'19507D',supportsVisibility:true}))
    timer=window.setTimeout(()=>ws.close(),8000)
    // Only the embedded rehearsal server receives the optional status report.
    const local = new URL(url).host===location.host && location.protocol==='http:'
    function report(){
      if(local && !stopped && ws.readyState===WebSocket.OPEN && window.trayReport)
        ws.send(JSON.stringify({type:'rehearsal_status',...window.trayReport}))
    }
    ws.onopen=()=>{
      if(stopped)return
      clearTimeout(timer)
      lastSeen=Date.now()
      status('待同步')
      send('handshake')
      send('sync_request')
      window.addEventListener('tray-report',report)
      report()
      heartbeat=window.setInterval(()=>{
        if(Date.now()-lastSeen>16000){ws.close();return}
        if(ws.readyState===WebSocket.OPEN)send('heartbeat')
      },5000)
    }
    ws.onmessage=e=>{
      if(stopped)return
      let payload:unknown
      try { payload=JSON.parse(e.data) } catch {invalid(); return}
      const result=message.safeParse(payload)
      if(!result.success){invalid();return}
      lastSeen=Date.now()
      if(result.data.type!=='heartbeat'){
        if(receive(result.data))retry=0
      }
    }
    ws.onclose=()=>{
      window.removeEventListener('tray-report',report)
      clearInterval(heartbeat)
      clearTimeout(timer)
      if(stopped)return
      status('重连中')
      timer=window.setTimeout(start,Math.min(8000,500*2**retry++))
    }
  }
  start()
  return ()=>{stopped=true;clearTimeout(timer);clearInterval(heartbeat);socket?.close()}
}
