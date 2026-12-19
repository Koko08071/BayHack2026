import { BoardPage } from './BoardPage'
import { useState } from 'react'
import { hardwareEndpoint } from './hardware'
import { boardPage } from './wifi'

export function WifiSetup({relay,pc, hardware, apply, cancel}:{
  relay:boolean; pc:string; hardware:string; apply:(address:string)=>void; cancel:()=>void
}) {
  const [gateway,setGateway] = useState('')
  const boardPortal = boardPage(gateway)
  const [lights, setLights] = useState(hardware)
  const [error, setError] = useState('')
  const secure = location.protocol === 'https:'
  function finish(){
    const addr = lights.trim()
    const endpoint = hardwareEndpoint(addr, pc, secure)
    if (!(endpoint instanceof URL) || endpoint.search) {
      setError(secure ? '请填写灯板联网后的 wss:// 地址。' : '请填写灯板联网后的 HTTP 或 WebSocket 地址。')
      return
    }
    apply(addr)
  }
  return <section className="wifi" aria-label="灯板 Wi-Fi 初始化">
    <h3>1 · 连接灯板热点</h3>
    <p>在手机设置里连接灯板自带的 Wi-Fi。即使提示无互联网也请保持连接，然后回到本页。</p>
    <label>热点网关地址<input value={gateway} onChange={e=>setGateway(e.target.value)} placeholder="输入串口显示的完整 HTTP 地址"/></label>
    {boardPortal && <a className="primary portal" href={boardPortal} target="_blank" rel="noopener noreferrer">打开灯板配网页 ↗</a>}
    <p>在灯板页面填写电脑所在的 Wi-Fi 名称和密码，保存后灯板会自动连接。页面打不开时，可在手机浏览器里直接输入上方地址。</p>
    <h3>2 · 切回电脑所在的 Wi-Fi</h3>
    <p>填入灯板配网成功后显示的网页地址。可先复制分色指令，再打开控制页粘贴测试。</p>
    <BoardPage/>
    {relay?<p>回到电脑控制台填入灯板新地址，开启自动控灯。退出配网后，手机继续同步拼搭步骤。</p>:<>
    <h3>自动控灯（可选）</h3>
    <p>推荐在电脑端填写新 IP，开启自动控灯并重新扫码。手机单独直连 HTTP 时，灯板须允许跨域。</p>
    <label>手机直连地址
      <input value={lights} onChange={e=>{setLights(e.target.value);setError('')}} placeholder={secure?'wss://board.example:81/lights':'http://board.example/'} autoCapitalize="none" spellCheck={false}/>
    </label>
    {!pc&&<p className="hint">当前为本地模拟，连接后会按模拟步骤亮灯。</p>}
    {error&&<p className="red" role="alert">{error}</p>}
    <button className="primary" disabled={!lights.trim()} onClick={finish}>连接灯板</button></>}
    <button className="cancel" onClick={cancel}>退出配网，恢复原连接</button>
  </section>
}
