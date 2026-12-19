import {steps,simulate} from './src/protocol'
import {writeFileSync} from 'node:fs'
const data:Record<string,unknown>={}
for(let n=1;n<=9;n++)for(const status of ['ready','correct','incorrect','waiting'] as const){
 data[n+'-'+status]={state:simulate(n,0,status),lights:{1:[0,0,0],2:[0,0,0],3:[0,0,0],4:[0,0,0]}}
}
writeFileSync('../steps.json',JSON.stringify(data,null,2))
