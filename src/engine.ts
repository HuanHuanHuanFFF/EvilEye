// All positions in the model are zero-based, absolute within a load.
// Keep original shell values separate from inversion parity.
export const items = {
  glass: ['放大镜', '查看当前一发，只有使用者知道结果'],
  phone: ['一次性手机', '从当前算起，获知第 3 发或更后面的一发'],
  beer: ['啤酒', '退出当前一发，保留行动权'],
  inverter: ['逆转器', '切换当前一发的类型，再次使用可还原'],
  saw: ['手锯', '本次伤害翻倍，空弹也会消耗效果'],
  smoke: ['香烟', '恢复 1 点血量，最多恢复到上限'],
  med: ['过期药品', '记录恢复 2 点或失去 1 点的实际结果'],
  adrenaline: ['肾上腺素', '拿取其他玩家的一件道具并立即使用'],
  jammer: ['干扰器', '指定一名对手跳过下次行动'],
  remote: ['遥控器', '反转行动顺序'],
} as const
export type Item = keyof typeof items
export const keys = Object.keys(items) as Item[]
export type Kind = 'live' | 'blank'
export const label = (k: Kind) => (k === 'live' ? '实弹' : '空弹')
export type Config = { names: string[]; max: number; live: number; blank: number; first: number }
export const defaults: Config = {
  names: ['我', '玩家 2', '玩家 3', '玩家 4'],
  max: 4,
  live: 3,
  blank: 2,
  first: 0,
}
export type Player = {
  name: string
  // Clockwise steps from the local seat. Live tables can have gaps.
  seatOffset?: number
  hp: number
  skip: boolean
  bag: Partial<Record<Item, number>>
  seen: number[]
  calls: number[][]
}
export type Slot = {
  flip: boolean
  raw?: Kind
  public?: boolean
  used?: 'shot' | 'beer' | 'unknown'
  // Public result is known, but prior events cannot explain the original type.
  result?: Kind
}
export type Round = {
  players: Player[]
  max: number
  active: number
  direction: number
  doubled: boolean
  stage: number
  live: number
  index: number
  slots: Slot[]
}
export type Use = {
  type: 'use'
  item: Item
  from?: number
  afterAdrenaline?: boolean
  target?: number
  kind?: Kind
  position?: number
  heal?: boolean
}
export type Action =
  | Use
  | { type: 'shot'; kind: Kind; target: number }
  | { type: 'mark'; position: number; kind: Kind; public: boolean }
  | { type: 'hp'; id: number; delta: number }
  | { type: 'turn'; id: number }
  | { type: 'edit'; id: number; name: string; bag: Player['bag'] }
  | { type: 'load'; live: number; blank: number; first: number }
export type Line = {
  text: string
  icon: Item | Kind | 'turn' | 'load' | 'edit' | 'hp'
  stage: number
  actor?: number
  time: string
}
export type Match = {
  base?: { round: Round; log: Line[] }
  initial: Config
  start: string
  entries: { action: Action; time: string }[]
  cursor: number
}
export function now() {
  return new Date().toTimeString().slice(0, 8)
}
export function create(initial: Config = defaults): Match {
  return { initial, start: now(), entries: [], cursor: 0 }
}
export function commit(match: Match, action: Action): Match {
  return {
    ...match,
    entries: [...match.entries.slice(0, match.cursor), { action, time: now() }],
    cursor: match.cursor + 1,
  }
}
function requireThat(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason)
}
export const remaining = (r: Round) => r.slots.length - r.index
// Bound the bitmask enumeration for custom multiplayer loads.
export const MAX_LOAD = 12
export const alive = (r: Round) => r.players.filter((p) => p.hp > 0).length
export const kindAt = (s: Slot): Kind | undefined =>
  s.result ?? (s.raw && (s.flip ? (s.raw === 'live' ? 'blank' : 'live') : s.raw))
export function init(c: Config, observed = false): Round {
  requireThat(
    c.names.length >= (observed ? 1 : 2) && c.names.length <= 4 && c.max >= 1 && c.max <= 10,
    '玩家人数或血量有误',
  )
  const r: Round = {
    players: c.names.map((name) => ({ name, hp: c.max, skip: false, bag: {}, seen: [], calls: [] })),
    max: c.max,
    active: c.first,
    direction: 1,
    doubled: false,
    stage: 0,
    live: 0,
    index: 0,
    slots: [],
  }
  load(r, c, observed)
  return r
}
function load(r: Round, c: Pick<Config, 'live' | 'blank' | 'first'>, observed: boolean) {
  const n = c.live + c.blank
  requireThat(
    Number.isInteger(c.live) &&
      Number.isInteger(c.blank) &&
      c.live >= 0 &&
      c.blank >= 0 &&
      n >= 1 &&
      n <= MAX_LOAD,
    '总数应为 1 到 ' + MAX_LOAD + ' 发',
  )
  requireThat(r.players[c.first] && (observed || r.players[c.first].hp), '请选择一位仍在场的玩家')
  r.live = c.live
  r.slots = Array.from({ length: n }, () => ({ flip: false }))
  r.stage++
  r.index = 0
  r.active = c.first
  r.doubled = false
  for (const p of r.players) {
    p.seen = []
    p.calls = []
  }
}
// Uniform permutations conditional on observed values. Unknown discarded
// positions remain in the sample space, even after the cursor moves on.
const byCount = new Map<number, number[]>()
function sequences(n: number, k: number) {
  const id = n * 16 + k
  if (!byCount.has(id)) {
    const seq: number[] = []
    for (let b = 0; b < 1 << n; b++) {
      let count = 0
      for (let j = b; j; j &= j - 1) count++
      if (count === k) seq.push(b)
    }
    byCount.set(id, seq)
  }
  return byCount.get(id)!
}
function compatible(r: Round, onlyPublic = false) {
  return sequences(r.slots.length, r.live).filter((b) =>
    r.slots.every(
      (s, i) => !s.raw || (onlyPublic && !s.public) || !!(b & (1 << i)) === (s.raw === 'live'),
    ),
  )
}
function worlds(r: Round, onlyPublic = false) {
  const out = compatible(r, onlyPublic)
  requireThat(out.length, '这个结果与装填数量或已知信息冲突，请先撤销或修正记录')
  return out
}
const bit = (b: number, i: number) => !!(b & (1 << i))
export function forecast(r: Round, onlyPublic = false) {
  if (r.slots.some((s) => s.result)) {
    // Retain the actual results and directly known hints. Do not guess which
    // earlier event caused a contradiction with the announced load.
    const probs = r.slots.map((s) => {
      const k = onlyPublic && !s.public ? undefined : kindAt(s)
      return k ? Number(k === 'live') : undefined
    })
    const left = probs.slice(r.index)
    const min = left.filter((p) => p === 1).length
    const max = left.length - left.filter((p) => p === 0).length
    return {
      probs,
      next: probs[r.index],
      totals: Array.from({ length: max - min + 1 }, (_, i) => min + i),
      cases: 0,
    }
  }
  const all = worlds(r, onlyPublic)
  const values = all.map((b) => r.slots.map((s, i) => Number(bit(b, i) !== s.flip)))
  const counts = values.map((v) => v.slice(r.index).reduce<number>((a, b) => a + b, 0))
  const totals = [...new Set(counts)].sort((a, b) => a - b)
  // A gap may include unobserved actions. Show bounds and certainties
  // without presenting a precise probability for ambiguous positions.
  const gap = totals.length > 1 && r.slots.some((s) => s.used === 'unknown')
  const probs = r.slots.map((_, i) => {
    const p = values.filter((v) => v[i]).length / all.length
    return gap && p > 0 && p < 1 ? undefined : p
  })
  return {
    probs,
    next: probs[r.index],
    totals,
    cases: all.length,
  }
}
// For each opponent enumerate possible locations of private calls. Values
// others might have learned never enter the local player's likelihood.
export function insight(r: Round, id: number) {
  const p = r.players[id]
  const next = forecast(r, id !== 0).next
  const direct = [...new Set(p.seen.filter((i) => i >= r.index))]
  const possible = [...new Set(p.calls.flat().filter((i) => i >= r.index && !direct.includes(i)))].sort(
    (a, b) => a - b,
  )
  const beliefs = new Set<number>()
  const result = (summary: string, level: 'yes' | 'maybe' | 'none') => ({
    summary,
    level,
    direct,
    possible,
    beliefs: beliefs.size ? [...beliefs].sort((a, b) => a - b) : next === undefined ? [] : [next],
  })
  if (!p.hp) return result('已出局', 'none')
  if (next === undefined) return result(remaining(r) ? '弹序记录不全' : '等待装填', 'none')
  if (next === 0 || next === 1)
    return result((id === 0 ? '已知' : '公开可推') + ' · 下一发' + label(next ? 'live' : 'blank'), 'yes')
  if (id === 0)
    return result(
      direct.length ? '已知第 ' + direct.map((i) => i - r.index + 1).join('、') + ' 发' : '暂无额外信息',
      direct.length ? 'yes' : 'none',
    )
  const add = (x: number, i: number) => x | (1 << i)
  let masks = new Set([p.seen.reduce(add, 0)])
  for (const call of p.calls) {
    masks = new Set([...masks].flatMap((m) => call.map((i) => add(m, i))))
  }
  const local = worlds(r),
    pub = worlds(r, true)
  for (const mask of masks) {
    // Opponent sees only the public observations plus the bits in this
    // mask. Our private data can rule out beliefs, never inform their odds.
    const options = new Map<number, { live: number; total: number }>()
    for (const b of pub) {
      const group = options.get(b & mask) ?? { live: 0, total: 0 }
      group.total++
      if (bit(b, r.index) !== r.slots[r.index].flip) group.live++
      options.set(b & mask, group)
    }
    for (const b of local) {
      const group = options.get(b & mask)!
      beliefs.add(group.live / group.total)
    }
  }
  if (direct.includes(r.index)) return result('已知下一发类型', 'yes')
  const certain = Number(beliefs.has(0)) + Number(beliefs.has(1))
  if (certain === beliefs.size) return result('可确定下一发类型', 'yes')
  if (certain) return result('可能知道下一发', 'maybe')
  if (direct.length)
    return result('已知第 ' + direct.map((i) => i - r.index + 1).join('、') + ' 发', 'yes')
  if (possible.length) return result('可能知道后续弹序', 'maybe')
  return result('暂无额外信息', 'none')
}
function observe(r: Round, i: number, k: Kind, visible: boolean, confirmed = false) {
  const s = r.slots[i]
  requireThat(s && (confirmed || !s.raw || kindAt(s) === k), '该位置已有不同结果，请先撤销对应记录')
  s.raw = s.flip ? (k === 'live' ? 'blank' : 'live') : k
  s.public = visible || s.public
  if (confirmed && !compatible(r).length) {
    delete s.raw
    s.result = k
  } else if (!confirmed && !r.slots.some((s) => s.result)) worlds(r)
}
export function nextPlayer(r: Round, checkSkip = true) {
  let i = r.active
  for (let n = 0; n < r.players.length; n++) {
    i = (i + r.direction + r.players.length) % r.players.length
    if (r.players[i].hp && (!checkSkip || !r.players[i].skip)) return i
  }
  return r.active
}
function advance(r: Round) {
  const skipped: string[] = []
  for (let n = 0; n < r.players.length * 2 && alive(r) > 0; n++) {
    r.active = nextPlayer(r, false)
    const p = r.players[r.active]
    if (!p.skip) break
    skipped.push(p.name)
    p.skip = false
  }
  r.doubled = false
  return skipped.length ? ' · 跳过 ' + skipped.join('、') : ''
}
function health(r: Round, p: Player, d: number) {
  const old = p.hp
  p.hp = Math.max(0, Math.min(r.max, p.hp + d))
  if (!p.hp) p.skip = false
  const delta = p.hp - old
  return delta === 0
    ? old === r.max
      ? '满血'
      : '血量不变'
    : (delta > 0 ? '+' : '') + delta + ' HP' + (!p.hp ? ' · 出局' : '')
}
export function bagSize(bag: Player['bag']) {
  return keys.reduce((n, k) => n + (bag[k] || 0), 0)
}
function consume(p: Player, k: Item) {
  if (p.bag[k]) p.bag[k]!--
}
export function step(r: Round, a: Action, time: string, observed = false): Line {
  let actor = r.active
  const me = r.players[actor]
  const line = (icon: Line['icon'], text: string, who: number | undefined = actor): Line => ({
    icon,
    text,
    actor: who,
    stage: r.stage,
    time,
  })
  if (a.type === 'load') {
    load(r, a, observed)
    return {
      icon: 'load',
      text: '重新装填 · ' + a.live + ' 实 / ' + a.blank + ' 空',
      stage: r.stage,
      time,
    }
  }
  if (a.type === 'edit') {
    const p = r.players[a.id]
    const name = a.name.trim()
    requireThat(
      name && name.length <= 10 && !r.players.some((q, i) => i !== a.id && q.name === name),
      '名称需唯一，长度为 1 到 10 个字符',
    )
    requireThat(bagSize(a.bag) <= 8, '最多持有 8 件道具')
    p.name = name
    p.bag = { ...a.bag }
    return line('edit', name + ' · 更新资料和道具', a.id)
  }
  if (a.type === 'hp') {
    const p = r.players[a.id]
    const desc = health(r, p, a.delta)
    if (!r.players[actor].hp) advance(r)
    return line('hp', p.name + ' ' + desc, a.id)
  }
  if (a.type === 'turn') {
    requireThat(r.players[a.id]?.hp, '该玩家已出局')
    r.active = a.id
    r.players[a.id].skip = false
    r.doubled = false
    return line('turn', '切换至 ' + r.players[a.id].name + ' 行动', a.id)
  }
  if (a.type === 'mark') {
    observe(r, a.position, a.kind, a.public)
    if (!a.public) r.players[0].seen.push(a.position)
    return line(
      a.kind,
      (a.public ? '公开' : '私有') + '标记 · 原第 ' + (a.position + 1) + ' 发' + label(a.kind),
      0,
    )
  }
  requireThat(remaining(r), '本轮已结束，请重新装填')
  // Host-confirmed play can resume at zero HP. Keep the recorded damage
  // and accept subsequent actions without inventing a revival or healing.
  requireThat(me && (observed || (me.hp && alive(r) > 1)), '本局已结束，请新建对局或校正血量')
  const i = r.index
  if (a.type === 'shot') {
    const target = r.players[a.target]
    requireThat(target && (observed || target.hp), '请选择仍在场的目标')
    observe(r, i, a.kind, true, observed)
    r.slots[r.index++].used = 'shot'
    let text = me.name + ' → ' + (target === me ? '自己' : target.name) + ' · ' + label(a.kind)
    if (a.kind === 'live') text += ' ' + health(r, target, r.doubled ? -2 : -1)
    r.doubled = false
    if (target !== me || a.kind === 'live') text += advance(r)
    return line(a.kind, text)
  }
  const k = a.item
  requireThat(k !== 'adrenaline', '请选择拿取的道具')
  let text = me.name + ' · '
  if (a.from !== undefined) {
    requireThat(a.from !== actor && r.players[a.from], '请选择其他玩家')
    if (!a.afterAdrenaline) consume(me, 'adrenaline')
    text += (a.afterAdrenaline ? '取用 ' : '肾上腺素取用 ') + r.players[a.from].name + ' 的'
  }
  // Live inventory is reconciled on the host's item event, even when
  // a jammer's subsequent target selection never arrives.
  if (!observed) consume(r.players[a.from ?? actor], k)
  text += items[k][0]
  switch (k) {
    case 'glass':
      me.seen.push(i)
      if (a.kind) observe(r, i, a.kind, false)
      text += a.kind ? ' · ' + label(a.kind) : ' · 已查看'
      break
    case 'phone': {
      const options = r.slots.map((_, j) => j).slice(i + 2)
      if (!options.length) {
        text += ' · 无信息'
        break
      }
      if (a.position === undefined) {
        requireThat(!a.kind, '请指定手机提示的位置')
        me.calls.push(options)
        text += ' · 位置未知'
      } else {
        requireThat(options.includes(a.position), '多人模式从第 3 发开始提示')
        me.seen.push(a.position)
        if (a.kind) observe(r, a.position, a.kind, false)
        text += ' · 第 ' + (a.position - i + 1) + ' 发' + (a.kind ? label(a.kind) : '未知')
      }
      break
    }
    case 'beer':
      if (a.kind) observe(r, i, a.kind, true, observed)
      r.slots[r.index++].used = 'beer'
      text += ' · 退出' + (a.kind ? label(a.kind) : '未知弹')
      break
    case 'inverter':
      r.slots[i].flip = !r.slots[i].flip
      text += r.slots[i].flip ? ' · 当前已逆转' : ' · 已还原'
      break
    case 'saw':
      requireThat(!r.doubled, '手锯效果已经生效')
      r.doubled = true
      text += ' · 伤害 ×2'
      break
    case 'smoke':
      // In live sessions the game sometimes records use with no heal.
      if (!observed) text += ' · ' + health(r, me, 1)
      break
    case 'med':
      requireThat(a.heal !== undefined, '请记录药品结果')
      text += ' · ' + health(r, me, a.heal ? 2 : -1)
      if (!me.hp) text += advance(r)
      break
    case 'jammer': {
      const target = r.players[a.target ?? -1]
      requireThat(
        target && (observed || target.hp) && target !== me && !target.skip,
        '请指定在场且未被干扰的对手',
      )
      target.skip = true
      text += ' → ' + target.name
      break
    }
    case 'remote':
      r.direction *= -1
      text += r.direction === 1 ? ' · 顺时针' : ' · 逆时针'
      break
  }
  return line(k, text)
}
export function replay(match: Match) {
  const round = match.base ? structuredClone(match.base.round) : init(match.initial)
  const log: Line[] = match.base
    ? [...match.base.log]
    : [
        {
          stage: 1,
          icon: 'load',
          time: match.start,
          text: '开始对局 · ' + round.live + ' 实 / ' + (round.slots.length - round.live) + ' 空',
        },
      ]
  for (const { action, time } of match.entries.slice(0, match.cursor))
    log.push(step(round, action, time))
  return { round, log }
}
