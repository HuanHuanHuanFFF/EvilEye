import { keys } from './engine.ts'
import type { Item } from './engine.ts'

const aliases: Record<Item, string[]> = {
  glass: ['放大镜', '放大鏡', 'magnifyingglass', 'magnifier', '查看当前子弹'],
  phone: ['一次性手机', '一次性電話', '手机', '手機', 'burnerphone', 'cellphone', '一次性电话'],
  beer: ['啤酒', '啤洒', 'beer', '退掉当前'],
  inverter: [
    '逆转器',
    '转换器',
    '反转器',
    '逆變器',
    '逆变器',
    '反相器',
    '反轉器',
    'inverter',
    'inverser',
    '极性转换',
  ],
  saw: ['手锯', '手鋸', '手铅', '短锯', '钢锯', 'handsaw', 'hacksaw'],
  smoke: ['香烟', '香菸', '香煙', '卷烟', '烟盒', '烟包', 'cigarette', 'cigaretle'],
  med: [
    '过期药',
    '过期的药',
    '過期藥',
    '过期肾',
    '过期的藥',
    'expiredmedicine',
    'expiredmedication',
    'expiredpills',
  ],
  adrenaline: ['肾上腺素', '腎上腺素', '肾上腺', 'adrenaline', 'adrenalin'],
  jammer: ['干扰器', '干擾器', '干扰仪', '屏蔽器', '干扰装置', '阻断器', 'jammer'],
  remote: ['遥控器', '遙控器', '遥控装置', 'remotecontrol', 'remote'],
}
export function recognizeNames(text: string) {
  const normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z\u3400-\u9fff]/g, '')
  return keys.filter((k) => aliases[k].some((s) => normalized.includes(s)))
}
export type Frame = { width: number; height: number; gray: Float32Array }
export type Region = { x: number; y: number; w: number; h: number }
export type Template = { item: Item; w: number; h: number; values: number[] }
export function frame(width: number, height: number, pixels: Uint8ClampedArray): Frame {
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++)
    gray[i] = pixels[4 * i] * 0.299 + pixels[4 * i + 1] * 0.587 + pixels[4 * i + 2] * 0.114
  return { width, height, gray }
}
// Zero-mean normalized cross-correlation over a grid of sample points.
// Only a coarse contrast signature is saved, never the source frame.
const dim = 10,
  size = dim * dim
function offsets(width: number, w: number, h: number) {
  return Int32Array.from(
    { length: size },
    (_, i) =>
      Math.floor(((Math.floor(i / dim) + 0.5) * h) / dim) * width +
      Math.floor((((i % dim) + 0.5) * w) / dim),
  )
}
export function train(f: Frame, box: Region, item: Item): Template {
  const { x, y, w, h } = box
  if (w < 10 || h < 10 || x < 0 || y < 0 || x + w > f.width || y + h > f.height)
    throw Error('请拖出稍大的方框，尽量贴合一个道具。')
  const v = Array.from(offsets(f.width, w, h), (i) => f.gray[y * f.width + x + i])
  const mean = v.reduce((a, b) => a + b) / size
  const norm = Math.hypot(...v.map((x) => x - mean))
  if (norm < 30) throw Error('选区缺少细节，请框选完整道具。')
  return { item, w, h, values: v.map((x) => (x - mean) / norm) }
}
export function detect(f: Frame, templates: Template[]) {
  const hits = new Map<Item, number>()
  for (const t of templates) {
    let best = 0
    const target = new Float32Array(t.values)
    for (const scale of [1, 0.88, 1.14, 0.75, 1.33]) {
      const w = Math.round(t.w * scale),
        h = Math.round(t.h * scale)
      const stride = Math.max(1, Math.round(Math.min(w, h) / 17))
      const lookup = offsets(f.width, w, h)
      for (let y = 0; y <= f.height - h; y += stride) {
        for (let x = 0; x <= f.width - w; x += stride) {
          const base = y * f.width + x
          let sum = 0,
            squares = 0,
            dot = 0
          for (let j = 0; j < size; j++) {
            const a = f.gray[base + lookup[j]]
            sum += a
            squares += a * a
            dot += target[j] * a
          }
          const ss = squares - (sum * sum) / size
          if (ss > 900 && dot > 0 && dot * dot > best * best * ss) best = dot / Math.sqrt(ss)
        }
      }
      if (best > 0.96) break
    }
    if (best > 0.81) hits.set(t.item, Math.max(best, hits.get(t.item) ?? 0))
  }
  return [...hits.keys()].sort((a, b) => hits.get(b)! - hits.get(a)!)
}
