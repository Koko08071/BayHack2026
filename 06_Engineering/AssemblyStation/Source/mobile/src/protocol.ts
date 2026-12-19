import {z} from 'zod'
export const steps=[
 {label:'1',title:'组装摇杆',description:'将橙色帽底孔对准绿色座的短柱，轻压到位。装好后暂存。',targets:['base','cap'],animation:'stick',nodes:[4,6],t:28},
 {label:'2a',title:'插第一根轴',description:'正壳内侧朝上，将第一根十字轴插入腰部孔位。',targets:['shell','axle'],animation:'axle1',nodes:[3,7],t:6},
 {label:'2b',title:'插第二根轴',description:'将第二根轴插入另一个腰孔。两根轴平行，两端中心孔留空。',targets:['axle'],animation:'axle2',nodes:[3,7,8],t:8},
 {label:'3',title:'合上外壳',description:'两根轴同时对准背壳，先压中间，再交替压合两端。',targets:['shell'],animation:'close',nodes:[3,7,8,0],t:12},
 {label:'4',title:'装背面长条',description:'背面朝上，将长条沿手柄长边横放，压入左侧圆槽。',targets:['wheel'],animation:'bar',nodes:[3,7,8,0,1],t:16},
 {label:'5',title:'装偏心旋钮',description:'小凸点朝外，沿绿色边缘将旋钮压进右槽。',targets:['dial'],animation:'dial',nodes:[3,7,8,0,1,2],t:20},
 {label:'6',title:'翻面装四键',description:'沿长轴上下翻面。四键装在左槽，与长条背靠背。',targets:['keys'],animation:'keys',nodes:[3,7,8,0,1,2,5],t:24},
 {label:'7',title:'装入摇杆',description:'取出开头组装的摇杆，压进正面右槽，确认底座平整。',targets:['stick'],animation:'finish',nodes:[3,7,8,0,1,2,5,4,6],t:28}
]
const channel=z.number().int().min(0).max(255)
const rgb=z.tuple([channel,channel,channel])
export const command=z.strictObject({'1':rgb,'2':rgb,'3':rgb,'4':rgb})
const header=z.object({sessionId:z.string().min(1),revision:z.number().int().nonnegative(),showAssembly:z.boolean().optional(),lights:command.optional(),hint:z.string().optional()})
const cue=z.object({
 mode:z.enum(['single','assembly','store']), side:z.union([z.literal(0),z.literal(1)]),
 index:z.number().int().nonnegative(),box:z.number().int().min(1).max(4),kind:z.string(),label:z.string()
})
const build=header.extend({cue:cue.optional(),type:z.literal('assembly_state'),modelId:z.literal('19507D'),step:z.number().int().min(1).max(8),totalSteps:z.literal(8),status:z.enum(['correct','ready','waiting','incorrect']),targetParts:z.array(z.string()),animationId:z.string(),error:z.object({code:z.string(),message:z.string()}).nullable()}).refine(s=>s.animationId===steps[s.step-1]?.animation&&s.targetParts.join(',')===steps[s.step-1]?.targets.join(',')&&(s.status!=='incorrect'||s.error!==null))
const event=z.union([build,header.extend({type:z.literal('completed'),modelId:z.literal('19507D')}),header.extend({type:z.literal('reset')})])
export type State=z.infer<typeof event>
export function showAssembly(state:State|null) {
 return !!state && state.type!=='reset' && state.showAssembly!==false
}
export const message=z.union([event,z.object({type:z.literal('heartbeat')})])
export function accept(last:State|null,next:State){
 return !last || last.sessionId!==next.sessionId || next.revision>last.revision?next:last
}
export function simulate(step:number,revision:number,status:'correct'|'incorrect'|'waiting'|'ready'='ready'):State {
 const h={sessionId:'demo',revision,modelId:'19507D' as const}
 if(step===9)return {...h,type:'completed'}
 const item=steps[step-1]
 return build.parse({...h,type:'assembly_state',step,totalSteps:8,status,targetParts:item.targets,animationId:item.animation,error:status==='incorrect'?{code:'WRONG_PART',message:'拿取不符，请核对本步零件。'}:null})
}
