/**
 * 创作：与「小搭」的对话页。
 *
 * 四个起点各是一条独立对话：先说清手边有什么 / 想做什么 / 想照着哪个作品做 / 有件成品要拆。
 * 接平台多模态模型：图片直接进上下文；视频抽帧后当图片进；方案落地后按步骤逐张出建模图。
 */

import { useEffect, useRef, useState } from 'react'
import { Brick } from '../home/Orbit'
import { Glyph } from '../../BuildCard'
import { aiChatBest, aiImage, type RichMessage, type RichPart } from '../../ai'
import { fileToDataUrl, videoFrames } from '../../services/media'
import './create.css'

type StartKey = 'materials' | 'idea' | 'reference' | 'product'

const STARTS = [
  { key:'materials', label:'我有材料', prompt:'这些积木能搭什么？', hint:'把手边的零件铺开拍张照，\n看看可以拼出哪些作品。', action:'上传零件照片' },
  { key:'idea', label:'我有想法', prompt:'想把什么变成积木？', hint:'描述你的想法，小搭会帮你列出材料，\n画出成品和每一步的拼法。', action:'写下我的想法' },
  { key:'reference', label:'看中作品', prompt:'试着搭出喜欢的作品', hint:'上传一张参考图，\n小搭会帮你拆分零件和拼搭步骤。', action:'上传参考图' },
  { key:'product', label:'我有成品', prompt:'倒着看拆解，学会复原', hint:'拍下从成品到散件的过程，\n小搭会帮你整理复原顺序。', action:'上传拆解视频' },
] as const

type Step = { id: number; text: string; figure?: string }
type Msg = {
  id: number
  role: 'me' | 'ai'
  text: string
  photo?: string
  video?: string
  figure?: string
  steps?: Step[]
}

const EMPTY: Record<StartKey, Msg[]> = { materials: [], idea: [], reference: [], product: [] }

/** 每个起点一套说法：同一件事，侧重点不同 */
const SYSTEM: Record<StartKey, string> = {
  materials:
    '你是「小搭」，陪人用积木把东西拼出来的搭子。现在对方在「我有材料」这一页，会说自己手上有哪些积木，也可能发照片。' +
    '判断这些件能拼成一个什么具体的东西，然后给出一套拼法。' +
    '照片里是散开的积木，先看清形状和颜色，再说话。' +
    '像身边懂行的人那样说，短、具体。不要表情符号，不要标题，不要 Markdown，不要客套话和总结句。',
  idea:
    '你是「小搭」，陪人用积木把东西拼出来的搭子。现在对方在「我有想法」这一页，会说他想拼成什么。' +
    '把这个想法落成一个能真拼出来的形状，然后给出一套拼法，并列出需要的积木。' +
    '想法明显拼不出来时，直接说换成什么更接近，别顺着哄。' +
    '像身边懂行的人那样说，短、具体。不要表情符号，不要标题，不要 Markdown，不要客套话和总结句。',
  reference:
    '你是「小搭」，陪人用积木把东西拼出来的搭子。现在对方在「看中作品」这一页，会发来别人的作品照片，想照着做一个。' +
    '先说出照片里这个东西由哪几块、什么颜色组成，再给出一套照着做的拼法，并指出还差哪些件。' +
    '照片拍得糊或者角度不对时，直接说哪一面没看清、要再拍一张。' +
    '像身边懂行的人那样说，短、具体。不要表情符号，不要标题，不要 Markdown，不要客套话和总结句。',
  product:
    '你是「小搭」，陪人用积木把东西拼出来的搭子。现在对方在「我有成品」这一页，想把手上一件拼好的东西拆开、反推出拼接步骤。' +
    '他会发来拆解视频里按时间抽的几帧，从帧里看清零件和拼法，然后倒着给出拼装步骤：先说最后装上的那块，再说底下的。' +
    '帧看不清时，直接说哪一块没看清、要他补一张照片。' +
    '像身边懂行的人那样说，短、具体。不要表情符号，不要标题，不要 Markdown，不要客套话和总结句。',
}

/** 让模型把「给人看的话」和「给生图模型的描述」分开交回来 */
const OUTPUT =
  '\n\n最后输出一个 JSON 对象，不要包代码块，也不要加别的字，格式：' +
  '{"reply":"开场一句话，不超过四十五字","steps":[{"text":"这一步做什么，一句话说清用哪块、放哪","image":"英文的生图描述"}],"final":"英文的成品图描述"}。' +
  '要求：steps 两到四步，按拼装顺序排；每步的 image 必须精确到这一块积木——写清几块、什么颜色、什么形状、摆在哪，四十词以内，' +
  '并且只画这一步涉及的积木，不要画出成品；final 必填，写清成品外形、配色、总共由哪几块组成，六十词以内。' +
  'reply 里不要出现 JSON 字样和步骤编号。'

/** 模型全挂时的兜底，别让对话停在转圈 */
const FALLBACK: Record<StartKey, string> = {
  materials: '网这边没连上。你先说说手上有哪些件，颜色和大概形状就行，我按这个先给你排。',
  idea: '网这边没连上。你先把想拼的东西再说具体一点，比如多大、用来做什么，我照着往下拆。',
  reference: '网这边没连上。照片我看到了，等网络回来我按角度给你拆步骤。',
  product: '网这边没连上。视频我看到了，等网络回来我按帧给你倒推步骤。',
}

type Plan = { reply: string; steps: { text: string; image: string }[]; final: string }

/** 从模型回复里抠出 { reply, steps, final }；抠不出来就整段当回复 */
function readPlan(raw: string): Plan {
  const text = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const obj = JSON.parse(body.slice(start, end + 1)) as {
        reply?: string
        steps?: { text?: string; image?: string }[]
        final?: string
      }
      const steps = (obj.steps ?? [])
        .filter((item) => item.text && item.text.trim())
        .slice(0, 4)
        .map((item) => ({ text: String(item.text).trim(), image: String(item.image ?? '').trim() }))
      if (obj.reply && obj.reply.trim()) {
        return { reply: obj.reply.trim(), steps, final: String(obj.final ?? '').trim() }
      }
    } catch {
      /* 不是合法 JSON，退回纯文本 */
    }
  }
  return { reply: text, steps: [], final: '' }
}

/** 限制并发生图：平台上同时开太多会被限流，两张两张来 */
async function runPool(jobs: (() => Promise<void>)[], limit = 2): Promise<void> {
  let next = 0
  const loops = Array.from({ length: Math.min(limit, jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next]
      next += 1
      await job()
    }
  })
  await Promise.all(loops)
}

export function CreateHub() {
  const [mode, setMode] = useState<StartKey>('materials')
  const [threads, setThreads] = useState<Record<StartKey, Msg[]>>(EMPTY)
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState('')
  const [videoName, setVideoName] = useState('')
  const [videoShots, setVideoShots] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  const stageRef = useRef<HTMLDivElement>(null)

  const active = STARTS.find((item) => item.key === mode) ?? STARTS[0]
  const msgs = threads[mode]
  const draft = useRef<HTMLInputElement>(null)
  const attachment = useRef<HTMLInputElement>(null)
  const canSend = Boolean(text.trim() || photo || videoName) && !busy

  useEffect(() => {
    const el = stageRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs, busy, mode])

  const pickFile = async (file: File) => {
    if (file.type.startsWith('video/')) {
      setVideoName(file.name)
      setVideoShots([])
      const frames = await videoFrames(file, 4)
      setVideoShots(frames)
      return
    }
    try {
      setPhoto(await fileToDataUrl(file))
    } catch {
      setPhoto('')
    }
  }

  const send = async () => {
    const said = text.trim()
    const shot = photo
    const clip = videoName
    const shots = videoShots
    if (busy || (!said && !shot && !clip)) return

    const at = mode
    const id = seq.current + 1
    seq.current = id + 20
    const before = threads[at]

    setThreads((all) => ({
      ...all,
      [at]: [...all[at], { id, role: 'me', text: said, photo: shot || undefined, video: clip || undefined }],
    }))
    setText('')
    setPhoto('')
    setVideoName('')
    setVideoShots([])
    setBusy(true)

    // 历史只带最近几轮的文字，照片不重复上传，省流量也省上下文
    const history: RichMessage[] = before.slice(-6).map((item) => ({
      role: item.role === 'me' ? 'user' : 'assistant',
      content: item.text || (item.photo ? '（我发了一张照片）' : '（我发了一段视频）'),
    }))

    const parts: RichPart[] = []
    if (said) parts.push({ type: 'text', text: said })
    if (clip) parts.push({ type: 'text', text: `这是拆解视频「${clip}」里按时间均匀抽的 ${shots.length} 帧，按顺序看。` })
    for (const frame of shots) parts.push({ type: 'image_url', image_url: { url: frame } })
    if (shot) parts.push({ type: 'image_url', image_url: { url: shot } })
    if (!parts.length) parts.push({ type: 'text', text: '看看这些能拼成什么。' })

    const messages: RichMessage[] = [
      { role: 'system', content: SYSTEM[at] + OUTPUT },
      ...history,
      { role: 'user', content: parts },
    ]

    let plan: Plan = { reply: FALLBACK[at], steps: [], final: '' }
    try {
      plan = readPlan(await aiChatBest(messages, { maxTokens: 1600, temperature: 0.5, timeoutMs: 40000 }))
    } catch {
      plan = { reply: FALLBACK[at], steps: [], final: '' }
    }

    const replyId = id + 1
    setThreads((all) => ({
      ...all,
      [at]: [
        ...all[at],
        {
          id: replyId,
          role: 'ai',
          text: plan.reply,
          steps: plan.steps.map((step, i) => ({ id: id + 100 + i, text: step.text })),
        },
      ],
    }))
    setBusy(false)

    const patch = (fn: (list: Msg[]) => Msg[]) =>
      setThreads((all) => ({ ...all, [at]: fn(all[at]) }))

    const setFigure = (figure: string) =>
      patch((list) => list.map((item) => (item.id === replyId ? { ...item, figure } : item)))

    const setStepFigure = (stepId: number, figure: string) =>
      patch((list) =>
        list.map((item) =>
          item.id === replyId && item.steps
            ? { ...item, steps: item.steps.map((s) => (s.id === stepId ? { ...s, figure } : s)) }
            : item,
        ),
      )

    // 每步一张 + 成品一张，按队列两张两张出
    const jobs: (() => Promise<void>)[] = []
    plan.steps.forEach((step, i) => {
      if (!step.image) return
      jobs.push(async () => {
        try {
          const url = await aiImage(
            'instruction diagram for assembling a toy building-block model, dark background, close view of only the bricks used in this step, each brick separated so its colour and position are clear. ' +
              step.image,
          )
          setStepFigure(id + 100 + i, url)
        } catch {
          /* 单步失败就不出图，不影响别的步骤 */
        }
      })
    })
    // 成品图模型偶尔漏字段，退回用 reply 当描述，别让成品图整张缺席
    const finalPrompt = plan.final || plan.reply
    if (finalPrompt) {
      jobs.push(async () => {
        try {
          const url = await aiImage(
            'toy building-block model assembled from plastic bricks, 3d render, soft studio light, dark background, centered product shot. ' +
              finalPrompt,
          )
          setFigure(url)
        } catch {
          /* 成品图失败留空 */
        }
      })
    }
    if (jobs.length) await runPool(jobs, 2)
  }

  const hasAttach = Boolean(photo || videoName)

  return (
    <div className="ch">
      <header className="lib-head"><h1>创作</h1></header>

      <div className="ap-seg ch-tabs" role="tablist" aria-label="从哪开始">
        {STARTS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={mode === item.key}
            className="ap-seg__item"
            onClick={() => {
              setMode(item.key)
              setText('')
              setPhoto('')
              setVideoName('')
              setVideoShots([])
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="ch-stage" ref={stageRef}>
        {msgs.length === 0 && !busy ? (
          <div className="ch-empty" key={mode}>
            <div className="create-sketch" aria-hidden>
              <Brick className="piece-left" color="aqua" />
              <Brick className="piece-right" color="lemon" />
              <Brick className="piece-main" color="violet" />
              <svg viewBox="0 0 200 160" fill="#8b75fa">
                <path d="M57 22Q59 35 70 36Q59 38 57 50Q55 38 44 36Q55 35 57 22M151 90Q153 99 161 100Q153 101 151 110Q149 101 141 100Q149 99 151 90"/>
                <circle cx="35" cy="59" r="3"/><circle cx="113" cy="18" r="2" />
              </svg>
            </div>
            <strong>{active.prompt}</strong>
            <p>{active.hint}</p>
            <button type="button" className="ch-pick" onClick={() => mode === 'idea' ? draft.current?.focus() : attachment.current?.click()}>
              {active.action} <Glyph name="arrow" />
            </button>
          </div>
        ) : (
          <div className="ch-msgs">
            {msgs.map((msg) => (
              <div key={msg.id} className={`ch-msg ch-msg--${msg.role}`}>
                {msg.text && <span>{msg.text}</span>}
                {msg.photo && <img className="ch-photo" src={msg.photo} alt="上传的照片" />}
                {msg.video && <span className="ch-clip">▶ {msg.video}</span>}
                {msg.figure && (
                  <img
                    className="ch-figure"
                    src={msg.figure}
                    alt="成品建模图"
                    onLoad={() => {
                      const el = stageRef.current
                      if (el) el.scrollTop = el.scrollHeight
                    }}
                  />
                )}
                {msg.steps && msg.steps.length > 0 && (
                  <div className="ch-steps">
                    {msg.steps.map((step, i) => (
                      <div key={step.id} className="ch-step">
                        <span className="ch-step__no">{i + 1}</span>
                        <p className="ch-step__text">{step.text}</p>
                        {step.figure ? (
                          <img
                            className="ch-step__pic"
                            src={step.figure}
                            alt={`第 ${i + 1} 步建模图`}
                            onLoad={() => {
                              const el = stageRef.current
                              if (el) el.scrollTop = el.scrollHeight
                            }}
                          />
                        ) : (
                          <span className="ch-step__wait">建模图在出</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="ch-msg ch-msg--ai ch-typing" aria-label="小搭正在想">
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="ch-bar">
        {hasAttach && (
          <span className="ch-attach">
            {photo ? <img src={photo} alt="" /> : <span className="ch-attach__clip">▶ {videoName}</span>}
            <button
              type="button"
              aria-label="移除附件"
              onClick={() => {
                setPhoto('')
                setVideoName('')
                setVideoShots([])
              }}
            >
              ×
            </button>
          </span>
        )}
        <label className="ch-plus" aria-label={mode === 'product' ? '上传视频' : '上传照片'}>
          +
          <input
            ref={attachment}
            type="file"
            accept={mode === 'product' ? 'video/*' : 'image/*'}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void pickFile(file)
              event.target.value = ''
            }}
          />
        </label>
        <input
          ref={draft}
          className="ch-input"
          value={text}
          placeholder={mode === 'idea' ? '比如，一辆能转弯的月球车' : '和小搭说说你的想法'}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send()
            }
          }}
        />
        <button type="button" className="ch-send" disabled={!canSend} aria-label="发送" onClick={() => void send()}>
          <Glyph name="arrow" />
        </button>
      </div>
    </div>
  )
}
