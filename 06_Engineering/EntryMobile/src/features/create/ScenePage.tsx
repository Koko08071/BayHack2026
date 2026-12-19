/**
 * 场景共创页：把拼好的手柄带进一段数字场景，用一句话局部修改。
 *
 * 分工：
 *  - SceneCanvas 负责画（纯本地、0.3 秒内可见）；
 *  - 这里负责「说一句话 → 结构化 patch → 合并 → 记住来源」；
 *  - 模型不可用时走 data/prebuilt 的本地规则，画面仍然会变。
 */

import { useEffect, useRef, useState } from 'react'
import { addNote, DEFAULT_SCENE, mergeScene, provenance, sceneSentence } from '../../domain/scene'
import type { SceneSpec, Work } from '../../domain/types'
import { fallbackSceneReply } from '../../data/prebuilt'
import { aiJson, type Turn } from '../../services/ai'
import { getOne, now, saveWork } from '../../services/store'
import { goBack, navigate } from '../../app/nav'
import { AskDock } from '../../app/AskDock'
import { Btn, PageHead, PartGlyph, Screen, Sheet, Spinner, Toast, useToast } from '../../app/ui'
import { SceneCanvas } from './SceneCanvas'
import './scene.css'

const OPENING = '这只手柄的两个圆环像两个相连的小广场，也像两张唱片。你想让它变成什么？'
const OPENING_QUICK = [
  '两个广场让我想到小时候和朋友去的游乐园，晚上也不打烊',
  '我想做成音乐舞台',
]
const LATER_QUICK = ['桥上再挂几盏灯', '安静一点', '做成音乐舞台', '天亮以后会是什么样']
const NAME_IDEAS = ['永不打烊的夏夜', '桥灯亮起的时候', '水面上的第二个乐园', '凌晨两点的音乐舞台']
const ASK_QUICK = ['桥上的灯为什么是暖黄的？', '这一处为什么来自我拼的东西？', '还能怎么改？']

interface Msg {
  id: string
  role: 'user' | 'assistant'
  text: string
}

interface SceneTurnResult {
  reply?: unknown
  patch?: unknown
  /** 本地兜底标记：aiJson 失败时会原样返回 fallback */
  local?: boolean
}

function urlBuildId(): string {
  const sources: string[] = []
  if (window.location.search) sources.push(window.location.search)
  const hash = window.location.hash
  const at = hash.indexOf('?')
  if (at >= 0) sources.push(hash.slice(at))
  for (let i = 0; i < sources.length; i += 1) {
    const params = new URLSearchParams(sources[i])
    const value = (params.get('build') ?? params.get('buildId') ?? '').trim()
    if (value) return value
  }
  return 'handle'
}

/** 旧数据 / 部分数据也能安全进入画布 */
function normalizeScene(value: SceneSpec | undefined): SceneSpec {
  // 第一次进入：给夜空一点烟花，「不要烟花，安静一点」才有可去掉的东西
  if (!value) return mergeScene(DEFAULT_SCENE, { particles: { fireworks: true } })
  const next = mergeScene(DEFAULT_SCENE, value)
  if (Array.isArray(value.notes)) {
    next.notes = value.notes
      .filter((note): note is string => typeof note === 'string' && note.trim().length > 0)
      .slice(-8)
  }
  return next
}

/** 只比较会影响画面的字段：标题和备注不算画面变化 */
function sameScene(a: SceneSpec, b: SceneSpec): boolean {
  const shape = (scene: SceneSpec) => ({
    time: scene.time,
    motif: scene.motif,
    sky: scene.sky,
    warm: scene.warm,
    accent: scene.accent,
    ferris: scene.ferris,
    pavilions: scene.pavilions,
    bridge: scene.bridge,
    water: scene.water,
    particles: scene.particles,
    fog: scene.fog,
  })
  return JSON.stringify(shape(a)) === JSON.stringify(shape(b))
}

/** 模型偶尔会写长，回复只保留一两句 */
function cleanReply(text: string): string {
  let value = text.replace(/\s+/g, ' ').trim()
  if (!value) return ''
  if (value.length > 76) value = value.slice(0, 74) + '…'
  return value
}

/** 给这个场景起一个像作品的名字 */
function sceneName(scene: SceneSpec): string {
  if (scene.motif === 'turntable') {
    return scene.time === 'night' ? '凌晨两点的音乐舞台' : '白天的双唱盘'
  }
  if (scene.time === 'night' && scene.water.show) return '永不打烊的夏夜'
  if (scene.time === 'day') return '白天也亮着灯的乐园'
  if (scene.particles.fireworks) return '有烟花的那个晚上'
  if (scene.fog > 0.5) return '雾里的摩天轮'
  return '桥灯亮起的时候'
}

/**
 * 最后一道保险：模型没改动画面时，只微调雾与桥灯，保证「换一句话，画面不同」。
 * 不碰结构，所以用户认可的部分仍然保留。
 */
function nudgeScene(scene: SceneSpec, text: string): { reply: string; patch: Record<string, unknown> } {
  const code = Array.from(text).reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  const fog = scene.fog > 0.5 ? Math.max(0.08, scene.fog - 0.18) : Math.min(0.72, scene.fog + 0.2)
  const warmth = scene.bridge.warmth > 0.6 ? 0.45 : 0.9
  const reply =
    code % 2 === 0
      ? '我先按氛围调了一档：雾收了一点、桥灯暖了一点，摩天轮和桥都原样留着。'
      : '这句我还没十足把握，先把雾和桥灯轻轻动了一点，结构没动。你可以说得再具体些。'
  return { reply, patch: { fog: Math.round(fog * 100) / 100, bridge: { warmth } } }
}

/** 粗略判断天空是不是「白天的蓝」：蓝色分量占优且够亮 */
function skyIsDay(hex: string): boolean {
  const value = hex.charAt(0) === '#' ? hex.slice(1) : hex
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false
  return b > r && b >= g && r + g + b > 300
}

/**
 * 模型很小，常常把「已经是一样的值」写进 patch。
 * 这里按用户原话兜一层：该挂的灯真的挂上、该安静真的安静、说保留的真的不动。
 * 只补用户点名的事，没提到的字段一律不碰。
 */
function enforceIntent(
  text: string,
  current: SceneSpec,
  next: SceneSpec,
): { scene: SceneSpec; touched: boolean } {
  const t = text.replace(/\s/g, '')
  const patch: Record<string, unknown> = {}
  const bridgePatch: Record<string, unknown> = {}
  const particlePatch: Record<string, unknown> = {}
  let hasBridge = false
  let hasParticles = false
  let touched = false

  const keepFerris = /(摩天轮|唱盘|轮子)/.test(t) && /(保留|留着|不要动|别动|原样)/.test(t)
  if (keepFerris && !next.ferris.show) {
    patch.ferris = { show: true }
    touched = true
  }
  const keepBridge = /桥/.test(t) && /(保留|留着|不要动|别动|原样)/.test(t)
  if (keepBridge && !next.bridge.show) {
    bridgePatch.show = true
    hasBridge = true
    touched = true
  }

  if (/桥/.test(t) && /(灯|光)/.test(t)) {
    const lights = Math.min(40, Math.max(next.bridge.lights, current.bridge.lights + 4, 12))
    const warmth = Math.max(next.bridge.warmth, 0.9)
    if (lights > next.bridge.lights || warmth > next.bridge.warmth + 0.001) {
      bridgePatch.lights = lights
      bridgePatch.warmth = warmth
      hasBridge = true
      touched = true
    }
  }

  if (/(暖黄|暖光|暖色|橘黄)/.test(t) && next.warm !== '#ffb86b') {
    patch.warm = '#ffb86b'
    touched = true
  }

  if (/(不要|别|去掉|取消|不放).*(烟花)/.test(t) && next.particles.fireworks) {
    particlePatch.fireworks = false
    hasParticles = true
    touched = true
  }

  if (/(安静|静一点|静一些|不要太吵|别吵)/.test(t)) {
    const quietTarget = current.particles.fireflies > 8 ? 8 : Math.max(0, current.particles.fireflies - 8)
    const fireflies = Math.min(next.particles.fireflies, quietTarget)
    const fog = Math.min(1, Math.max(next.fog, current.fog + 0.2))
    const needFlies = fireflies < next.particles.fireflies
    const needFog = fog > next.fog + 0.001
    const needFireworks = next.particles.fireworks
    if (needFlies || needFog || needFireworks) {
      if (needFlies) particlePatch.fireflies = fireflies
      if (needFireworks) particlePatch.fireworks = false
      hasParticles = hasParticles || needFlies || needFireworks
      if (needFog) patch.fog = Math.round(fog * 100) / 100
      touched = true
    }
  }

  const wantsDay = /(白天|天亮|早上|清晨|晴朗|大白天)/.test(t)
  const wantsNight = /(夜晚|晚上|深夜|入夜|夜里)/.test(t)
  if (wantsDay) {
    if (next.time !== 'day') {
      patch.time = 'day'
      touched = true
    }
    if (!skyIsDay(next.sky[0]) || !skyIsDay(next.sky[1])) {
      patch.sky = ['#9fc6e8', '#dfeaf2']
      touched = true
    }
    if (next.particles.stars > 0) {
      particlePatch.stars = 0
      hasParticles = true
      touched = true
    }
  }
  if (wantsNight) {
    if (next.time !== 'night') {
      patch.time = 'night'
      touched = true
    }
    if (skyIsDay(next.sky[0]) || skyIsDay(next.sky[1])) {
      patch.sky = ['#0b1220', '#1c2a3a']
      touched = true
    }
    if (next.particles.stars < 20) {
      particlePatch.stars = 90
      hasParticles = true
      touched = true
    }
  }

  if (hasBridge) patch.bridge = bridgePatch
  if (hasParticles) patch.particles = particlePatch
  if (!touched) return { scene: next, touched: false }
  return { scene: mergeScene(next, patch), touched: true }
}

/** 用中文说清这一句改了哪几处（最多四条） */
function describeChange(current: SceneSpec, next: SceneSpec): string {
  const parts: string[] = []
  if (current.particles.fireworks && !next.particles.fireworks) parts.push('烟花去掉了')
  if (next.bridge.lights > current.bridge.lights) {
    parts.push(`桥上多挂了 ${next.bridge.lights - current.bridge.lights} 盏暖黄的灯`)
  } else if (next.bridge.warmth > current.bridge.warmth + 0.02) {
    parts.push('桥上的灯更暖了')
  }
  if (next.particles.fireflies < current.particles.fireflies) parts.push('萤火虫少了一些')
  if (next.fog > current.fog + 0.02) parts.push('雾厚了一点')
  if (current.time !== next.time) parts.push(next.time === 'night' ? '天暗回了夜里' : '天亮了')
  if (current.motif !== next.motif) {
    parts.push(next.motif === 'turntable' ? '两个圆环变成了双唱盘' : '回到了摩天轮')
  }
  if (current.water.show !== next.water.show) {
    parts.push(next.water.show ? '水面上有了倒影' : '水面收起来了')
  }
  if (current.pavilions.show !== next.pavilions.show) {
    parts.push(next.pavilions.show ? '四座小亭亮起来了' : '小亭收起来了')
  }
  if (current.ferris.cabins !== next.ferris.cabins) parts.push(`座舱变成了 ${next.ferris.cabins} 个`)
  if (current.warm !== next.warm && next.warm === '#ffb86b') parts.push('光换成了暖黄')
  if (current.sky.join() !== next.sky.join()) parts.push('天空换了一种颜色')
  return parts.slice(0, 4).join('，')
}

function buildTurns(scene: SceneSpec, history: Msg[], text: string): Turn[] {
  const system = [
    '你是「小搭」，陪用户把亲手拼好的实体变成一段会动的数字场景。',
    '这件实物是一只手柄：两片圆盘、四颗彩键、中间一处连接。用户认可的对应关系是：圆盘→摩天轮的两个圆环，彩键→四座小亭，连接处→一座桥。',
    '当前场景的完整 JSON（SceneSpec）：',
    JSON.stringify(scene),
    '',
    '字段含义：',
    'time 昼夜；motif 摩天轮或双唱盘；sky 天空两色；warm 暖光色；accent 点缀色；',
    'ferris.show/speed/glow/cabins 摩天轮（motif 为 turntable 时是唱盘）；',
    'pavilions.show/colors/glow 四座小亭；bridge.show/lights/warmth 桥与桥灯；',
    'water.show/reflection 水面倒影；particles.fireflies/stars/fireworks 萤火虫、星星、烟花；fog 雾的浓度。',
    '输出规则：',
    '1. 只输出 JSON：{"reply":"...","patch":{...}}。',
    '2. patch 只能包含这些字段：time、motif、sky、warm、accent、ferris、pavilions、bridge、water、particles、fog。',
    '3. 只改用户这句话明确要求的部分；用户说保留的部分、没有提到的部分，绝对不要写进 patch。',
    '4. 嵌套对象只写要改的键（例如只改桥灯就写 {"bridge":{"warmth":0.9}}），不要重写整个对象。',
    '5. 颜色用 #rrggbb；数值在合理范围内（glow / warmth / reflection / fog 为 0–1，lights 不超过 40，cabins 3–16）。',
    '6. reply 用中文一到两句口语，说清改了什么、什么没动；不用「我将」「为您」，不寒暄、不解释规则。',
    '7. 如果用户要的画面和现在不同，patch 至少要真正改变一个字段。',
    '8. 参考映射：「桥上挂暖黄的灯」→ {"bridge":{"lights":16,"warmth":0.9},"warm":"#ffb86b"}；',
    '   「安静一点」→ {"particles":{"fireflies":8,"fireworks":false},"fog":0.55}；',
    '   「不要烟花」→ {"particles":{"fireworks":false}}；「保留摩天轮和桥」→ 不要写 ferris、bridge 的 show。',
  ].join('\n')
  const recent: Turn[] = history.slice(-6).map((message) => ({
    role: message.role,
    content: message.text,
  }))
  return [{ role: 'system', content: system }, ...recent, { role: 'user', content: text }]
}

export function ScenePage({ id }: { id: string }) {
  const [work, setWork] = useState<Work | null>(null)
  const [scene, setScene] = useState<SceneSpec | null>(null)
  const [messages, setMessages] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [provOpen, setProvOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [name, setName] = useState('')

  const workRef = useRef<Work | null>(null)
  const sceneRef = useRef<SceneSpec | null>(null)
  const messagesRef = useRef<Msg[]>([])
  const pendingRef = useRef(false)
  const aliveRef = useRef(true)
  const seqRef = useRef(0)
  const logRef = useRef<HTMLDivElement>(null)
  const { toast, show } = useToast()

  messagesRef.current = messages

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    void (async () => {
      const found = await getOne('works', id)
      if (!alive) return
      const at = now()
      let value: Work = found ?? {
        id,
        title: '我的作品',
        buildId: urlBuildId(),
        createdAt: at,
        updatedAt: at,
      }
      const loaded = normalizeScene(value.scene)
      if (!value.scene) {
        value = { ...value, scene: loaded, updatedAt: at }
        await saveWork(value)
        if (!alive) return
      }
      workRef.current = value
      sceneRef.current = loaded
      setWork(value)
      setScene(loaded)
      const lastNote = loaded.notes.length > 0 ? loaded.notes[loaded.notes.length - 1] : ''
      const hello = lastNote
        ? `上次你说「${lastNote.length > 18 ? lastNote.slice(0, 18) + '…' : lastNote}」。现在的画面是${sceneSentence(loaded)}，想接着改哪里？`
        : OPENING
      seqRef.current = 1
      setMessages([{ id: 'm1', role: 'assistant', text: hello }])
    })()
    return () => {
      alive = false
    }
  }, [id])

  useEffect(() => {
    const el = logRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages, pending])

  function push(role: Msg['role'], body: string): void {
    seqRef.current += 1
    const item: Msg = { id: `m${seqRef.current}`, role, text: body }
    setMessages((prev) => [...prev, item])
  }

  function applyScene(next: SceneSpec, current: Work): void {
    const saved: Work = { ...current, scene: next, updatedAt: now() }
    workRef.current = saved
    sceneRef.current = next
    setScene(next)
    setWork(saved)
    void saveWork(saved)
  }

  async function send(rawText: string): Promise<void> {
    const value = rawText.trim()
    const currentScene = sceneRef.current
    const currentWork = workRef.current
    if (!value || !currentScene || !currentWork || pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    push('user', value)
    setText('')
    try {
      const local = fallbackSceneReply(value, currentScene)
      const turns = buildTurns(currentScene, messagesRef.current, value)
      const result = await aiJson<SceneTurnResult | null>(
        turns,
        { reply: local.reply, patch: local.patch, local: true },
        { temperature: 0.45, timeoutMs: 12000 },
      )
      if (!aliveRef.current) return

      const aiOk = result !== null && typeof result === 'object' && result.local !== true
      const localOnly = !aiOk
      let reply = ''
      let patch: unknown = local.patch
      if (aiOk && result) {
        patch = result.patch
        if (typeof result.reply === 'string') reply = cleanReply(result.reply)
      }

      const enforced = enforceIntent(value, currentScene, mergeScene(currentScene, patch))
      let next = enforced.scene
      const kept = /(保留|留着|不要动|别动|原样)/.test(value)
        ? '；摩天轮和桥都原样留着'
        : '；其余部分没动'

      if (sameScene(next, currentScene)) {
        const fallback = enforceIntent(value, currentScene, mergeScene(currentScene, local.patch))
        if (!sameScene(fallback.scene, currentScene)) {
          next = fallback.scene
          const changed = describeChange(currentScene, next)
          reply = changed ? `${changed}${kept}。` : local.reply
        } else {
          const nudge = nudgeScene(currentScene, value)
          next = mergeScene(currentScene, nudge.patch)
          reply = nudge.reply
        }
      } else {
        const changed = describeChange(currentScene, next)
        const robotic = /我将|我会|为您|好的[，,]/.test(reply)
        if (localOnly || enforced.touched || robotic) {
          if (changed) reply = `${changed}${kept}。`
          if (!reply) reply = local.reply
        } else if (!reply) {
          reply = local.reply
        }
      }

      next = addNote(next, value)
      applyScene(next, currentWork)
      push('assistant', reply)
    } finally {
      pendingRef.current = false
      if (aliveRef.current) setPending(false)
    }
  }

  async function quickSave(): Promise<void> {
    const currentWork = workRef.current
    const currentScene = sceneRef.current
    if (!currentWork || !currentScene) return
    const saved: Work = { ...currentWork, scene: currentScene, updatedAt: now() }
    workRef.current = saved
    setWork(saved)
    await saveWork(saved)
    show('场景已保存')
  }

  function openSave(): void {
    if (!scene) return
    setName(sceneName(scene))
    setSaveOpen(true)
  }

  async function commitSave(): Promise<void> {
    const currentWork = workRef.current
    const currentScene = sceneRef.current
    if (!currentWork || !currentScene) return
    const title = (name.trim() || sceneName(currentScene)).slice(0, 20)
    const saved: Work = { ...currentWork, title, scene: currentScene, updatedAt: now() }
    workRef.current = saved
    setWork(saved)
    await saveWork(saved)
    setSaveOpen(false)
    navigate(`#/w/${saved.id}`)
  }

  if (!work || !scene) {
    return (
      <Screen className="sc-page">
        <PageHead title="场景共创" onBack={() => goBack('#/create')} />
        <div className="sc-loading">
          <Spinner label="正在打开你的作品…" />
        </div>
      </Screen>
    )
  }

  const rows = provenance(scene)
  const realRows = rows.filter((row) => row.source === '实物')
  const ownRows = rows.filter((row) => row.source === '你的描述')
  const quick = messages.length <= 1 ? OPENING_QUICK : LATER_QUICK
  const askContext = [
    '你是「小搭」，正在陪用户把一个拼好的手柄变成数字场景。',
    `当前场景：${sceneSentence(scene)}。`,
    `场景参数：${JSON.stringify({
      time: scene.time,
      motif: scene.motif,
      warm: scene.warm,
      accent: scene.accent,
      ferris: scene.ferris,
      bridge: scene.bridge,
      pavilions: scene.pavilions,
      water: scene.water,
      particles: scene.particles,
      fog: scene.fog,
    })}。`,
    `每一处的来源：${rows.map((row) => `${row.label}（${row.source}）`).join('；')}。`,
    '用户在这里主要是提问与确认；如果他想改画面，提醒他直接在场景页下方的输入框说一句。',
    '用中文一两句回答，不要输出 JSON，不要寒暄。',
  ].join('')

  return (
    <Screen className="sc-page">
      <PageHead
        title={work.title}
        subtitle="把这件实物，改成一幅能留住的样子"
        onBack={() => goBack('#/create')}
        right={<Btn kind="ghost" size="md" onClick={() => void quickSave()}>保存</Btn>}
      />

      <div className="sc-source">
        <div className="sc-thumb">
          {work.photo ? (
            <img src={work.photo} alt="实物照片" />
          ) : (
            <PartGlyph kind="module" color={scene.accent} size={26} />
          )}
        </div>
        <div className="sc-source__text">
          <p className="sc-source__title">{work.photo ? '实物就在手边' : '来自你的拼搭'}</p>
          <p className="sc-source__sub">两片圆盘 · 四颗彩键 · 中间连接处</p>
        </div>
        <span className="sc-source__badge">实物</span>
      </div>

      <div className="sc-stage">
        <SceneCanvas scene={scene} />
        <div className="sc-stage__meta" aria-hidden="true">
          <span>{sceneSentence(scene)}</span>
          <i className="sc-live" />
        </div>
      </div>

      <section className="ap-card sc-chat" aria-label="和小搭一起改场景">
        <div className="sc-log" ref={logRef} aria-live="polite">
          {messages.map((message) => (
            <div key={message.id} className={'sc-msg sc-msg--' + message.role}>
              <p>{message.text}</p>
            </div>
          ))}
          {pending ? (
            <div className="sc-typing" role="status">
              <i />
              <i />
              <i />
              <span className="sr-only">小搭正在改画面</span>
            </div>
          ) : null}
        </div>

        <div className="sc-suggest">
          {quick.map((item) => (
            <button
              key={item}
              type="button"
              className="sc-suggest__item"
              disabled={pending}
              onClick={() => void send(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <form
          className="sc-compose"
          onSubmit={(event) => {
            event.preventDefault()
            void send(text)
          }}
        >
          <input
            className="sc-input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="说说你想怎么改…"
            aria-label="描述你想改的地方"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={60}
          />
          <button type="submit" className="sc-send" aria-label="发送" disabled={!text.trim() || pending}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V5M6 11l6-6 6 6" />
            </svg>
          </button>
        </form>
        <p className="sc-hint">说得具体一点，画面改得更准；没提到的部分会原样留着。</p>
      </section>

      <div className="sc-prov">
        <button
          type="button"
          className="sc-prov__head"
          onClick={() => setProvOpen((open) => !open)}
          aria-expanded={provOpen}
        >
          <span>这一处来自哪里</span>
          <span className="sc-prov__state">{provOpen ? '收起' : '展开'}</span>
        </button>
        {provOpen ? (
          <div className="sc-prov__grid">
            <div className="sc-prov__col">
              <h3>实物</h3>
              {realRows.length > 0 ? (
                realRows.map((row) => (
                  <span key={row.label} className="sc-prov__tag">
                    {row.label}
                  </span>
                ))
              ) : (
                <p className="sc-prov__empty">这一版里暂时没有来自实物的部分。</p>
              )}
            </div>
            <div className="sc-prov__col">
              <h3>你的描述</h3>
              {ownRows.length > 0 ? (
                ownRows.map((row) => (
                  <span key={row.label} className="sc-prov__tag">
                    {row.label}
                  </span>
                ))
              ) : (
                <p className="sc-prov__empty">你说过的要求会一条条记在这里。</p>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="sc-bottom">
        <Btn kind="ghost" onClick={() => goBack('#/mine')}>
          先看看别的
        </Btn>
        <Btn kind="primary" onClick={openSave}>
          保存作品
        </Btn>
      </div>

      <AskDock title="问小搭 · 场景共创" context={askContext} quick={ASK_QUICK} />
      <Toast text={toast} />

      <Sheet
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="保存这个场景"
        footer={
          <Btn full kind="primary" onClick={() => void commitSave()}>
            保存并进入作品页
          </Btn>
        }
      >
        <div className="ap-stack ap-gap-12">
          <div className="ap-field">
            <label className="ap-label" htmlFor="sc-name">
              给这个作品起个名字
            </label>
            <input
              id="sc-name"
              className="ap-input sc-name-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={20}
              enterKeyHint="done"
            />
          </div>
          <div className="sc-ideas">
            {NAME_IDEAS.map((idea) => (
              <button key={idea} type="button" className="sc-idea" onClick={() => setName(idea)}>
                {idea}
              </button>
            ))}
          </div>
          <p className="ap-small ap-muted">保存后会进入作品页，之后还能回来继续改。</p>
        </div>
      </Sheet>
    </Screen>
  )
}
