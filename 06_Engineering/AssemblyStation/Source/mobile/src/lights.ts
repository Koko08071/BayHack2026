import {command as lightCommand,type State} from './protocol'
import type {z} from 'zod'
export const bins=['1','2','3','4'] as const
export type LightCommand=z.infer<typeof lightCommand>
export function lightsFor(state:State|null):LightCommand|null{
 if(!state)return null
 if(state.lights)return state.lights
 if(state.type==='assembly_state'&&state.status!=='incorrect')return null
 const c:[number,number,number]=[state.type==='assembly_state'?255:0,0,0]
 return {1:c,2:c,3:c,4:c}
}
export function createLightSender(socket: Pick<WebSocket, 'readyState' | 'send'>) {
  let previous = ''
  return (command: LightCommand) => {
    const result = lightCommand.safeParse(command)
    if (!result.success || socket.readyState !== 1) return false
    const frame = JSON.stringify(result.data)
    if (frame === previous) return false
    try {
      socket.send(frame)
      previous = frame
      return true
    } catch { return false }
  }
}
export {lightCommand}
