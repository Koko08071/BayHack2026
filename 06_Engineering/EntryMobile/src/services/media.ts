/** 图片处理：拍照 / 选图 → 压缩成可存 IndexedDB 的 dataURL */

const MAX_EDGE = 1400
const QUALITY = 0.82

/** 把 File / Blob 读成压缩后的 JPEG dataURL，长边不超过 1400px */
export async function fileToDataUrl(file: Blob): Promise<string> {
  const bitmap = await decode(file)
  if (!bitmap) throw new Error('这张图片读不出来')
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('画布不可用')
  ctx.drawImage(bitmap, 0, 0, w, h)
  if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close()
  return canvas.toDataURL('image/jpeg', QUALITY)
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      /* 某些浏览器不支持 from-image，退回普通解码 */
      try {
        return await createImageBitmap(file)
      } catch {
        /* 继续用 <img> */
      }
    }
  }
  const url = URL.createObjectURL(file)
  try {
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = url
    })
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
  }
}

/** dataURL 的大致字节数 */
export function dataUrlBytes(dataUrl: string): number {
  const idx = dataUrl.indexOf(',')
  if (idx < 0) return 0
  const b64 = dataUrl.slice(idx + 1)
  return Math.floor((b64.length * 3) / 4)
}

/** 把一张图片裁成正方形并压到指定尺寸（头像 / 档案缩略图） */
export async function squareThumb(dataUrl: string, size = 320): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('图片读取失败'))
    el.src = dataUrl
  })
  const side = Math.min(img.width, img.height)
  const sx = (img.width - side) / 2
  const sy = (img.height - side) / 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return dataUrl
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/jpeg', 0.8)
}

/** 等视频 seek 到指定时间点，解码出一帧可画的画面 */
function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener('seeked', done)
      resolve()
    }
    video.addEventListener('seeked', done)
    const limit = Number.isFinite(video.duration) && video.duration > 0 ? video.duration - 0.06 : time
    video.currentTime = Math.max(0, Math.min(time, limit))
  })
}

/**
 * 从视频里均匀抽 count 帧，压成 JPEG dataURL。
 * 模型不收视频，只能拿图；拆解视频按时间均匀取，才看得到前后变化。
 * 视频读不出来就返回空数组，由调用方退回到「只发文件名」。
 */
export async function videoFrames(file: Blob, count = 4): Promise<string[]> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.src = url
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    await new Promise<void>((resolve, reject) => {
      const ok = () => resolve()
      const fail = () => reject(new Error('这段视频读不出来'))
      video.addEventListener('loadeddata', ok, { once: true })
      video.addEventListener('error', fail, { once: true })
      video.load()
    })
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return []
    const frames: string[] = []
    for (let i = 0; i < count; i++) {
      const at = duration ? (duration * (i + 0.5)) / count : 0
      await seekTo(video, at)
      const vw = video.videoWidth || 720
      const vh = video.videoHeight || 1280
      const scale = Math.min(1, 900 / Math.max(vw, vh))
      canvas.width = Math.max(1, Math.round(vw * scale))
      canvas.height = Math.max(1, Math.round(vh * scale))
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.8))
    }
    return frames
  } catch {
    return []
  } finally {
    URL.revokeObjectURL(url)
  }
}
