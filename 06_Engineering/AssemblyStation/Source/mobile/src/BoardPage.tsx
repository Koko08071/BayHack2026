import { useState } from 'react'
import type { LightCommand } from './lights'
import { boardPage, defaultBoardPage } from './wifi'

const key = 'matter-board-page'
function savedPage(){
  try { return boardPage(localStorage.getItem(key)??'') ?? defaultBoardPage }
  catch { return defaultBoardPage }
}

const colors: LightCommand = {1:[255,0,0],2:[0,255,0],3:[0,0,255],4:[0,0,0]}
const off: LightCommand = {1:[0,0,0],2:[0,0,0],3:[0,0,0],4:[0,0,0]}

export function BoardPage({current}:{current?:LightCommand|null}){
  const [address,edit] = useState(savedPage)
  const [result,setResult] = useState('')
  const url = boardPage(address)
  function remember(){
    if (url) try { localStorage.setItem(key,url) } catch { /* storage optional */ }
  }
  async function copy(frame:LightCommand){
    const json = JSON.stringify(frame)
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(json)
      else {
        const field=document.createElement('textarea')
        field.value=json
        field.readOnly=true
        field.style.cssText='position:fixed;top:0;left:0;opacity:0'
        document.body.appendChild(field)
        try {
          field.select()
          field.setSelectionRange(0,json.length)
          if(!document.execCommand('copy'))throw Error()
        } finally {field.remove()}
      }
      setResult('已复制，请在灯板网页粘贴并发送。')
    } catch {setResult(json)}
  }
  return <section className="board-page" aria-label="灯板网页试灯">
    <label>灯板控制页 · 手动试灯
      <input type="url" value={address} onChange={e=>edit(e.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false}/>
    </label>
    <div className="copy-row">
      {current&&<button type="button" onClick={()=>copy(current)}>复制当前指令</button>}
      <button type="button" onClick={()=>copy(colors)}>复制分色</button>
      <button type="button" onClick={()=>copy(off)}>复制熄灯</button>
    </div>
    {result.startsWith('{')?<label>请长按复制<input readOnly value={result} onFocus={e=>e.target.select()}/></label>:
      <p role="status">{result||'分色测试依次为红、绿、蓝、灭。'}</p>}
    {url?<a className="primary" href={url} target="_blank" rel="noopener noreferrer" onClick={remember}>打开灯板控制页 ↗</a>:
      <p className="red">请填写灯板返回的 HTTP 或 HTTPS 网页地址。</p>}
  </section>
}
