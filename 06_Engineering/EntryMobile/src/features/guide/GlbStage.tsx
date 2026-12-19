import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import './glb.css'

export interface GlbStageProps {
  /** glb 地址，例如 /models/19507D.glb */
  src: string
  /** 第几步（1 起）。用来按 steps 显示已经装好的部分 */
  step?: number
  /** 每一步涉及的 mesh 名（mesh 名 = 零件 id）。不传就整模型常显 */
  steps?: string[][]
  /** 额外要高亮的 mesh 名（例如识别说这一件刚装上） */
  highlight?: string[]
  className?: string
}

interface LoadState {
  status: 'loading' | 'ready' | 'error'
  progress: number
  detail: string
}

/**
 * glb 渲染层：队友的 3D 模型直接放 public/models 就能显示。
 *
 * 约定（写进 docs/HANDOFF.md）：
 *  - 一个作品一个 .glb；
 *  - 如果模型按零件拆了 mesh，mesh 名用零件 id（例如 axle_01），
 *    前端就能按步骤只显示「已经装上」的零件；
 *  - 没拆也可以，整模型常显，只是没有逐件显示。
 */
export function GlbStage({ src, step, steps, highlight = [], className = '' }: GlbStageProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<LoadState>({ status: 'loading', progress: 0, detail: '' })
  const sceneRef = useRef<THREE.Scene | null>(null)
  const meshMapRef = useRef<Map<string, THREE.Object3D>>(new Map())

  /* 建场景、加载模型 */
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    let disposed = false
    setState({ status: 'loading', progress: 0, detail: '' })

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#08080a')
    sceneRef.current = scene
    meshMapRef.current = new Map()

    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 200)
    camera.position.set(0, 0.6, 2.4)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    mount.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.enablePan = false
    controls.minDistance = 0.4
    controls.maxDistance = 8
    controls.autoRotate = true
    controls.autoRotateSpeed = 0.5

    // 三点光：主光偏暖、侧光偏冷，模拟台面棚拍
    const key = new THREE.DirectionalLight('#fff4e2', 2.6)
    key.position.set(2.4, 3.6, 2.6)
    const fill = new THREE.DirectionalLight('#cfe1ff', 1.1)
    fill.position.set(-2.6, 1.4, 1.8)
    const rim = new THREE.DirectionalLight('#ffffff', 1.4)
    rim.position.set(0, 2.2, -3)
    const ambient = new THREE.HemisphereLight('#dfe8ff', '#1a1a1e', 1.1)
    scene.add(key, fill, rim, ambient)

    const resize = () => {
      const rect = mount.getBoundingClientRect()
      const width = Math.max(1, rect.width)
      const height = Math.max(1, rect.height)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(mount)

    let raf = 0
    const tick = () => {
      if (disposed) return
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    tick()

    const loader = new GLTFLoader()
    loader.load(
      src,
      (gltf) => {
        if (disposed) return
        const model = gltf.scene
        scene.add(model)

        // 按零件 id 建索引：mesh 名 / userData.partId 都认
        model.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return
          const partId =
            (typeof child.userData?.partId === 'string' && child.userData.partId) ||
            child.name ||
            ''
          if (partId) meshMapRef.current.set(partId, child)
        })

        // 居中 + 按包围球和视野角自适应相机，保证整件模型都在画面里
        const box = new THREE.Box3().setFromObject(model)
        const sphere = box.getBoundingSphere(new THREE.Sphere())
        const center = box.getCenter(new THREE.Vector3())
        model.position.sub(center)
        const radius = Math.max(sphere.radius, 0.001)
        const vFov = (camera.fov * Math.PI) / 180
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
        const fitFov = Math.min(vFov, hFov)
        const distance = (radius / Math.sin(fitFov / 2)) * 1.25
        camera.position.set(distance * 0.35, radius * 0.4, distance)
        camera.near = Math.max(0.001, distance / 100)
        camera.far = distance * 100
        camera.updateProjectionMatrix()
        controls.target.set(0, 0, 0)
        controls.update()

        setState({ status: 'ready', progress: 100, detail: '' })
      },
      (event) => {
        if (disposed) return
        if (event.total > 0) {
          setState((prev) => ({
            ...prev,
            progress: Math.round((event.loaded / (event.total ?? 1)) * 100),
          }))
        }
      },
      (err) => {
        if (disposed) return
        setState({ status: 'error', progress: 0, detail: String(err).slice(0, 160) })
      },
    )

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      controls.dispose()
      scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose()
          const material = child.material
          if (Array.isArray(material)) material.forEach((item) => item.dispose())
          else material.dispose()
        }
      })
      renderer.dispose()
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement)
      sceneRef.current = null
      meshMapRef.current = new Map()
    }
  }, [src])

  /* 步骤变化：只显示该步骤之前的零件，其余隐藏 */
  useEffect(() => {
    const map = meshMapRef.current
    if (map.size === 0 || !steps || steps.length === 0) return
    const installed = new Set<string>()
    const limit = Math.max(0, Math.min(steps.length, (step ?? 0)))
    for (let i = 0; i < limit; i += 1) {
      for (const id of steps[i] ?? []) installed.add(id)
    }
    for (const [id, object] of map) {
      // 只处理能对上 steps 的 mesh；对不上的保持原样
      const mentioned = steps.some((group) => group.includes(id))
      if (!mentioned) continue
      object.visible = installed.has(id)
    }
  }, [step, steps, state.status])

  /* 高亮：给指定 mesh 加一点自发光 */
  useEffect(() => {
    const map = meshMapRef.current
    if (map.size === 0) return
    const targets = new Set(highlight)
    for (const [id, object] of map) {
      if (!(object instanceof THREE.Mesh)) continue
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue
        if (targets.has(id)) {
          material.emissive.set('#ffb86b')
          material.emissiveIntensity = 0.55
        } else {
          material.emissive.set('#000000')
          material.emissiveIntensity = 0
        }
      }
    }
  }, [highlight, state.status])

  return (
    <div className={'glb ' + className}>
      <div className="glb__mount" ref={mountRef} />
      {state.status === 'loading' ? (
        <div className="glb__overlay">
          <span className="glb__spin" />
          <span>{state.progress > 0 ? `模型加载 ${state.progress}%` : '模型加载中'}</span>
        </div>
      ) : null}
      {state.status === 'error' ? (
        <div className="glb__overlay glb__overlay--error">
          <p className="glb__err-title">这个模型还读不出来</p>
          <p className="glb__err-text">{src}</p>
          {state.detail ? <p className="glb__err-detail">{state.detail}</p> : null}
          <p className="glb__err-hint">把 .glb 放进 public/models/，或在电脑上打开上传页（npm run drop）</p>
        </div>
      ) : null}
    </div>
  )
}
