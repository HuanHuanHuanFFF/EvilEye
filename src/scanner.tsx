import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, ScanLine, Trash2, CircleStop } from 'lucide-react'
import { Modal } from './dialogs.tsx'
import { Art } from './art.tsx'
import { items, keys } from './engine.ts'
import type { Item } from './engine.ts'
import { frame, recognizeNames, train } from './recognition.ts'
import type { Region, Template } from './recognition.ts'
import { storageKey } from './storage.ts'
interface Host {
  postMessage: (message: string) => void
  addEventListener: (name: 'message', fn: (e: MessageEvent<string>) => void) => void
  removeEventListener: (name: 'message', fn: (e: MessageEvent<string>) => void) => void
}
export const native = (window as Window & { chrome?: { webview?: Host } }).chrome?.webview
const bank = storageKey('signatures')
declare const MATCH_WORKER: string
function match(canvas: HTMLCanvasElement, samples: Template[]): Promise<Item[]> {
  if (!samples.length) return Promise.resolve([])
  const input = smallFrame(canvas)
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([MATCH_WORKER], { type: 'text/javascript' }))
    const worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = ({ data }) => {
      worker.terminate()
      resolve(data)
    }
    worker.onerror = () => {
      worker.terminate()
      reject(new Error('图样识别失败'))
    }
    worker.postMessage({ frame: input, samples }, [input.gray.buffer])
  })
}
function stored(): Template[] {
  try {
    return JSON.parse(localStorage.getItem(bank) || '[]')
  } catch {
    return []
  }
}
function smallFrame(canvas: HTMLCanvasElement) {
  const s = document.createElement('canvas')
  const scale = Math.min(1, 448 / Math.max(canvas.width, canvas.height))
  s.width = Math.round(canvas.width * scale)
  s.height = Math.round(canvas.height * scale)
  const c = s.getContext('2d')!
  c.drawImage(canvas, 0, 0, s.width, s.height)
  return frame(s.width, s.height, c.getImageData(0, 0, s.width, s.height).data)
}
function ocr(canvas: HTMLCanvasElement) {
  return new Promise<string>((resolve, reject) => {
    if (!native) {
      resolve('')
      return
    }
    const id = crypto.randomUUID() + ':'
    const done = (event: MessageEvent<string>) => {
      if (!event.data.startsWith(id)) return
      clearTimeout(timer)
      native.removeEventListener('message', done)
      const value = event.data.slice(id.length)
      if (value.startsWith('!')) reject(new Error(value.slice(1)))
      else resolve(value)
    }
    const timer = setTimeout(() => {
      native.removeEventListener('message', done)
      reject(Error('系统识别超时，可换一张截图或记录图样。'))
    }, 12000)
    native.addEventListener('message', done)
    const data =
      canvas.width * canvas.height <= 1000000
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', 0.96)
    native.postMessage('ocr:' + id + data.split(',')[1])
  })
}
type Props = {
  close: () => void
  choose: (item: Item) => void
  actor: string
  monitor: (value: boolean) => void
  visible: boolean
}
export function Scanner({ close, choose, actor, monitor, visible }: Props) {
  const [samples, setSamples] = useState(stored)
  const [source, setSource] = useState(false)
  const [hits, setHits] = useState<Item[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [region, crop] = useState<Region>()
  const [label, setLabel] = useState<Item>('glass')
  const [stream, watch] = useState<MediaStream>()
  const [learning, learn] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const origin = useRef<number[] | undefined>(undefined)
  const lock = useRef(false)
  function save(next: Template[]) {
    try {
      localStorage.setItem(bank, JSON.stringify(next))
      setSamples(next)
    } catch {
      setNote('无法保存图样，请检查本机存储空间。')
    }
  }
  async function read(source: HTMLVideoElement | ImageBitmap) {
    if (lock.current || !canvas.current) return
    const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width
    const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height
    if (!w || !h) return
    lock.current = true
    setBusy(true)
    crop(undefined)
    try {
      const dest = canvas.current
      const s = Math.max(w, h) < 480 ? 2 : Math.min(1920 / Math.max(w, h), 1)
      dest.width = Math.round(w * s)
      dest.height = Math.round(h * s)
      const ctx = dest.getContext('2d')!
      ctx.drawImage(source, 0, 0, dest.width, dest.height)
      setSource(true)
      let message = ''
      const [matches, text] = await Promise.all([
        match(dest, samples).catch((e) => {
          message = e.message
          return []
        }),
        ocr(dest).catch((e) => {
          message = e.message
          return ''
        }),
      ])
      const found = [...new Set([...recognizeNames(text), ...matches])]
      setHits(found)
      setNote(
        message ||
          (found.length
            ? '请选择实际使用的道具，确认后才会记入对局。'
            : '没有匹配结果。试试带道具名称的截图，或拖框保存图样。'),
      )
    } catch {
      setNote('无法读取画面，请尝试窗口模式或粘贴截图。')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function stop() {
    stream?.getTracks().forEach((t) => t.stop())
    watch(undefined)
    monitor(false)
  }
  async function load(f?: File) {
    if (!f) return
    if (lock.current) {
      setNote('上一帧正在处理，请稍后重试。')
      return
    }
    stop()
    try {
      const img = await createImageBitmap(f)
      await read(img)
      img.close()
    } catch {
      setNote('请选择可读的截图文件。')
    }
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (e.clipboardData?.files[0]) void load(e.clipboardData.files[0])
    }
    if (visible) window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  })
  useEffect(() => {
    if (!stream) return
    const v = video.current!
    v.srcObject = stream
    const end = () => {
      watch(undefined)
      monitor(false)
    }
    stream.getVideoTracks()[0].onended = end
    v.onloadeddata = () => void read(v)
    void v.play().catch(() => {
      if (v.srcObject) setNote('窗口播放受限，请重新选择游戏窗口。')
    })
    const timer = setInterval(() => void read(v), 1800)
    return () => {
      clearInterval(timer)
      v.srcObject = null
      for (const t of stream.getTracks()) {
        t.onended = null
        t.stop()
      }
    }
  }, [stream])
  async function capture() {
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      if (!canvas.current) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      learn(false)
      watch(s)
    } catch {
      setNote('未选择窗口或此版本不支持共享，请用 Ctrl + V 粘贴截图。')
    }
  }
  function point(e: React.PointerEvent) {
    const rect = canvas.current!.getBoundingClientRect()
    const unit = (v: number) => Math.min(1, Math.max(0, v))
    return [unit((e.clientX - rect.left) / rect.width), unit((e.clientY - rect.top) / rect.height)]
  }
  function remember() {
    if (!region) return
    try {
      const f = smallFrame(canvas.current!)
      const sample = train(
        f,
        {
          x: Math.floor(f.width * region.x),
          y: Math.floor(f.height * region.y),
          w: Math.floor(f.width * region.w),
          h: Math.floor(f.height * region.h),
        },
        label,
      )
      if (samples.length >= 30) throw Error('已保存 30 个图样，请先移除旧图样。')
      save([...samples, sample])
      crop(undefined)
      setNote('已添加' + items[label][0] + '图样，可换一张相似视角的截图验证。')
    } catch (e) {
      setNote((e as Error).message)
    }
  }
  return (
    <>
      {!visible && (
        <div className="watchbar">
          <span className="green">● 识别中</span>
          <div className="candidates">
            {hits.length ? (
              hits.map((k) => (
                <button key={k} title={'确认使用' + items[k][0]} onClick={() => choose(k)}>
                  <Art item={k} />
                  {items[k][0]}
                </button>
              ))
            ) : (
              <span className="muted">等待道具出现</span>
            )}
          </div>
          <button title="停止采集" onClick={stop}>
            <CircleStop />
            停止
          </button>
        </div>
      )}
      <Modal
        title="识别道具"
        close={() => {
          stop()
          close()
        }}
        wide
        shown={visible}
      >
        <div className="scan-actions">
          <button className="primary" onClick={stream ? stop : capture}>
            <Camera />
            {stream ? '停止并定格' : '选择游戏窗口'}
          </button>
          <button className="plain" onClick={() => file.current?.click()}>
            <ImagePlus />
            打开截图
          </button>
          {stream && (
            <button
              className="plain"
              onClick={() => {
                monitor(true)
                close()
              }}
            >
              收起并持续识别
            </button>
          )}
          <input
            ref={file}
            type="file"
            hidden
            accept="image/*"
            onChange={(e) => {
              void load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
        <p className="hint">
          {native
            ? '自动识别中英文道具名与已保存的图样。'
            : '浏览器版可识别已保存的图样，中英文文字识别请打开桌面版。'}
          支持 Ctrl + V 粘贴。窗口采集每隔约 2 秒扫描一次。收起可持续识别，点 × 停止。
        </p>
        <video autoPlay muted playsInline hidden ref={video} />
        {!source && (
          <button className="drop" onClick={() => file.current?.click()}>
            <ScanLine />
            打开或粘贴游戏截图
          </button>
        )}
        <div className="preview" hidden={!source}>
          <div className="bounds">
            <canvas
              ref={canvas}
              onPointerDown={(e) => {
                if (stream) return
                e.currentTarget.setPointerCapture(e.pointerId)
                origin.current = point(e)
                crop(undefined)
              }}
              onPointerMove={(e) => {
                if (!origin.current) return
                const [a, b] = origin.current,
                  [x, y] = point(e)
                crop({ x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(x - a), h: Math.abs(y - b) })
              }}
              onLostPointerCapture={() => {
                origin.current = undefined
              }}
            />
            {region && (
              <div
                className="crop"
                style={{
                  left: region.x * 100 + '%',
                  top: region.y * 100 + '%',
                  width: region.w * 100 + '%',
                  height: region.h * 100 + '%',
                }}
              />
            )}
          </div>
        </div>
        {source && !stream && (
          <div className="scan-actions learn">
            <select
              aria-label="图样名称"
              value={label}
              onChange={(e) => setLabel(e.target.value as Item)}
            >
              {keys.map((k) => (
                <option key={k} value={k}>
                  {items[k][0]}
                </option>
              ))}
            </select>
            <button className="soft" disabled={!region} onClick={remember}>
              保存框选图样
            </button>
          </div>
        )}
        {(note || busy) && (
          <p className="hint" role="status">
            {busy && !stream ? '正在本机识别…' : note}
          </p>
        )}
        {!!hits.length && (
          <>
            <h3>{actor} · 确认使用</h3>
            <div className="scan-actions choices">
              {hits.map((k) => (
                <button className="plain" onClick={() => choose(k)} key={k}>
                  <Art item={k} />
                  {items[k][0]}
                </button>
              ))}
            </div>
          </>
        )}
        <button className="text" onClick={() => learn(!learning)}>
          本机图样库（{samples.length} / 30）{learning ? '收起' : '管理'}
        </button>
        {learning && (
          <>
            <p className="hint">
              对无文字画面，先停止采集，在截图上紧贴道具拖框，选名称后保存。图样只适合相近视角和比例，每类可以保存多个。仅在本机保留低分辨率亮度特征。
            </p>
            <div className="scan-actions">
              {samples.map(({ item }, i) => (
                <button
                  className="plain"
                  disabled={!!stream}
                  key={i}
                  title="删除此图样"
                  onClick={() => save(samples.filter((_, j) => j !== i))}
                >
                  {items[item][0]} {i + 1}
                  <Trash2 />
                </button>
              ))}
            </div>
          </>
        )}
      </Modal>
    </>
  )
}
