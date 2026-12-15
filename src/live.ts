import { create, forecast, init, nextPlayer, remaining, step } from './engine.ts'
import type { Action, Item, Kind, Line, Match, Round, Use } from './engine.ts'

// Confirmed by game events in multiplayer 2.2.0.6. Do not assume that a
// previously unseen ID is medicine or treat it as a known change to the load.
const itemFor: Partial<Record<number, Item>> = {
  1: 'saw',
  2: 'glass',
  3: 'jammer',
  4: 'smoke',
  5: 'beer',
  6: 'phone',
  8: 'adrenaline',
  9: 'inverter',
  10: 'remote',
}
type Seat = { seat: number; name: string }
type RoundStart = {
  type: 'round'
  hp: number
  round: number
  first: number
  roster: Seat[]
  present: number[]
  me: number
}
export type Event = { time: string } & (
  | RoundStart
  | { type: 'table' | 'end' | 'malformed' }
  | { type: 'load'; live: number; blank: number; first: number }
  | { type: 'loading'; live: number; blank: number; first: number }
  | { type: 'grab'; seat: number; id: number }
  | { type: 'place'; seat: number; cell: number }
  | {
      type: 'item'
      seat: number
      owner: number
      id: number
      cell: number
      steal: boolean
      kind?: Kind
      offset?: number
    }
  | { type: 'secondary'; seat: number; target: number; id: number }
  | { type: 'shot'; seat: number; target: number; kind: Kind; left: number; double: boolean }
  | { type: 'turn'; pass: boolean; from: number; next: number; winner: number; empty: boolean }
  | { type: 'pass'; next: number }
  | { type: 'leave'; seat: number }
  | { type: 'health'; hp: number }
)
export type FeedState = 'waiting' | 'starting' | 'live' | 'review' | 'error' | 'missing'
export type Batch = { status: FeedState; events: Event[]; reset?: boolean }
type View = { round: Round; log: Line[] }
type Pending = { actor: number; from?: number; line: Line }
const check = (ok: unknown, msg: string) => {
  if (!ok) throw new Error(msg)
}
export function toManual(view: View): Match {
  return { ...create(), base: structuredClone(view) }
}
export class GameTable {
  view?: View
  seats: number[] = []
  own = -1
  ended = false
  private issue = ''
  get warning() {
    const r = this.view?.round
    if (this.issue) return this.issue
    if (r && remaining(r)) {
      if (r.slots.some((s) => s.result)) return '弹序有冲突，继续记录实际结果'
      if (r.slots.some((s) => s.used === 'unknown') && forecast(r).next === undefined)
        return '剩余数量已对齐，部分弹位未知'
    }
    return ''
  }
  group = 0
  time = ''
  private held = new Map<number, number>()
  private cells = new Map<string, number>()
  private pending?: Pending
  private healthTarget?: { id: number; heal?: Line }
  private skipped = new Set<number>()
  private waiting = false
  private preview?: View
  private fresh = true
  readonly stats = { loads: 0, shots: 0, uses: 0, health: 0, placed: 0, corrected: 0 }
  private first(e: RoundStart, time: string) {
    this.reset()
    const seats = [...new Set([...e.roster.map((p) => p.seat), ...e.present])]
    if (!seats.length) {
      this.ended = true
      return
    }
    check(seats.length <= 4 && seats.includes(e.first), '缺少完整座位信息')
    this.own = e.me
    const order = (seat: number) => (seat - (e.me >= 0 ? e.me : 0) + 4) % 4
    this.seats = seats.sort((a, b) => order(a) - order(b))
    const used = new Set(['我'])
    const names = this.seats.map((seat) => {
      if (seat === e.me) return '我'
      let name = e.roster
        .find((p) => p.seat === seat)
        ?.name.trim()
        .slice(0, 10)
      if (!name || used.has(name) || name === 'empty') name = '座位 ' + (seat + 1)
      while (used.has(name)) name += '#'
      used.add(name)
      return name
    })
    const r = init({ names, max: e.hp, first: this.seats.indexOf(e.first), live: 1, blank: 0 }, true)
    if (this.seats.includes(e.me)) {
      r.players.forEach((player, i) => {
        player.seatOffset = order(this.seats[i])
      })
    }
    r.live = 0
    r.slots = []
    r.stage = 0
    this.group = e.round + 1
    this.view = {
      round: r,
      log: [
        {
          time,
          stage: 1,
          icon: 'load',
          text: '第 ' + this.group + ' 局 · ' + names.length + ' 人 · ' + e.hp + ' HP',
        },
      ],
    }
    this.time = time
    this.waiting = true
    this.fresh = false
    this.ended = false
    if (this.seats[0] !== this.own) this.issue = '未确定我的座位，私有提示已忽略'
  }
  private reset() {
    this.held.clear()
    this.cells.clear()
    this.skipped.clear()
    this.pending = undefined
    this.healthTarget = undefined
    this.issue = ''
    this.fresh = true
  }
  private id(seat: number) {
    const i = this.seats.indexOf(seat)
    check(i >= 0, '座位缺失，等待下一局')
    return i
  }
  private act(action: Action, time: string, gap = 0, replace?: Line) {
    const v = this.view!
    // A rejected observation must not leave a partially changed load.
    const candidate = structuredClone(v.round)
    for (let i = 0; i < gap; i++) candidate.slots[candidate.index++].used = 'unknown'
    const line = step(candidate, action, time, true)
    if (candidate.slots[candidate.index - 1]?.result && candidate.index > v.round.index)
      line.text += ' · 以实际结果为准'
    v.round = candidate
    if (replace) Object.assign(replace, line)
    else v.log.push(line)
    return line
  }
  private actor(id: number) {
    const r = this.view!.round
    if (r.active !== id) {
      r.active = id
      r.players[id].skip = false
    }
  }
  // Trust the seat named by the host even if it was previously eliminated.
  // Only use local HP to select a replacement when resolving a jammer.
  private nextSeat(r: Round, seat: number) {
    let next = this.id(seat)
    for (let i = 0; i < r.players.length; i++) {
      const p = r.players[next]
      if ((i === 0 || p.hp) && !p.skip && !this.skipped.has(next)) break
      p.skip = false
      this.skipped.delete(next)
      next = (next + r.direction + r.players.length) % r.players.length
    }
    return next
  }
  private removeCell(owner: number, cell: string) {
    const id = this.cells.get(cell)
    if (id === undefined) return
    this.cells.delete(cell)
    const key = itemFor[id]
    if (!key) return
    const bag = this.view!.round.players[owner].bag
    if (bag[key]) bag[key]!--
  }
  private item(e: Extract<Event, { type: 'item' }>) {
    const v = this.view!,
      r = v.round
    const actor = this.id(e.seat),
      owner = this.id(e.owner)
    const k = itemFor[e.id]
    if (!k) throw Error('未识别道具 ' + e.id)
    // A steal can report a different grid index from the original placement.
    // Only debit a matching item from this owner. A missing placement does
    // not invalidate the host's use event or an unrelated item in that cell.
    const prefix = e.owner + '/'
    const reported = prefix + e.cell
    const cell =
      this.cells.get(reported) === e.id
        ? reported
        : [...this.cells].find(([key, id]) => key.startsWith(prefix) && id === e.id)?.[0]
    if (cell) this.removeCell(owner, cell)
    this.actor(actor)
    this.stats.uses++
    this.pending = undefined
    const from = e.steal ? owner : undefined
    if (k === 'adrenaline') {
      v.log.push({
        actor,
        time: e.time,
        icon: k,
        text: r.players[actor].name + ' · 肾上腺素',
        stage: r.stage,
      })
      return
    }
    if (k === 'jammer') {
      const line: Line = {
        actor,
        time: e.time,
        icon: k,
        stage: r.stage,
        text:
          r.players[actor].name +
          ' · ' +
          (from === undefined ? '' : '取用 ' + r.players[from].name + ' 的') +
          '干扰器 · 目标未确认',
      }
      v.log.push(line)
      this.pending = { actor, from, line }
      return
    }
    const a: Use = { type: 'use', item: k, from, afterAdrenaline: e.steal }
    if (k === 'glass' && e.seat === this.own) a.kind = e.kind
    if (k === 'beer') a.kind = e.kind
    if (k === 'phone' && e.seat === this.own && e.offset && e.kind) {
      a.position = r.index + e.offset - 1
      a.kind = e.kind
    }
    const line = this.act(a, e.time)
    if (k === 'smoke') this.healthTarget = { id: actor, heal: line }
  }
  private handle(e: Event) {
    if (e.type === 'table') {
      this.reset()
      this.view = undefined
      this.ended = false
      return
    }
    if (e.type === 'round') {
      this.first(e, e.time)
      return
    }
    if (e.type === 'end') {
      this.ended = true
      return
    }
    if (e.type === 'malformed') throw Error('日志有不完整事件')
    const v = this.view
    if (this.fresh || !v || this.ended) return
    const r = v.round
    if (e.time) this.time = e.time
    switch (e.type) {
      case 'grab':
        this.held.set(e.seat, e.id)
        return
      case 'place': {
        const id = this.held.get(e.seat)
        this.held.delete(e.seat)
        const k = id && itemFor[id]
        if (!k || !id) throw Error('无法识别发放的道具 ' + (id ?? ''))
        const owner = this.id(e.seat)
        const bag = r.players[owner].bag
        const key = e.seat + '/' + e.cell
        check(Number.isInteger(e.cell) && e.cell >= 0 && e.cell < 8, '道具格超出范围')
        this.removeCell(owner, key)
        this.cells.set(key, id)
        bag[k] = (bag[k] || 0) + 1
        this.stats.placed++
        return
      }
      case 'load': {
        this.stats.loads++
        this.healthTarget = undefined
        this.pending = undefined
        const first = this.nextSeat(r, e.first)
        this.skipped.clear()
        this.act({ type: 'load', first, live: e.live, blank: e.blank }, e.time)
        this.waiting = false
        if (this.seats[0] === this.own) this.issue = ''
        return
      }
      case 'health': {
        if (this.healthTarget === undefined) return
        const { id, heal } = this.healthTarget
        const player = r.players[id]
        check(e.hp >= 0 && e.hp <= r.max, '血量超出上限')
        if (heal) {
          const delta = e.hp - player.hp
          heal.text += ' · ' + (delta === 0 ? '血量不变' : (delta > 0 ? '+' : '') + delta + ' HP')
        } else if (player.hp !== e.hp) this.stats.corrected++
        player.hp = e.hp
        this.stats.health++
        this.healthTarget = undefined
        return
      }
      case 'leave': {
        const id = this.seats.indexOf(e.seat)
        if (id < 0) return
        const player = r.players[id]
        if (this.pending?.actor === id) this.pending = undefined
        player.hp = 0
        player.skip = false
        v.log.push({ time: this.time, stage: r.stage, icon: 'turn', text: player.name + ' · 离开对局' })
        if (r.active === id) r.active = nextPlayer(r)
        return
      }
      case 'item':
        this.healthTarget = undefined
        this.item(e)
        return
      case 'secondary': {
        const pending = this.pending
        if (!pending || e.id !== 3 || pending.actor !== this.id(e.seat))
          throw Error('缺少干扰器使用记录')
        this.pending = undefined
        this.actor(pending.actor)
        this.act(
          {
            type: 'use',
            item: 'jammer',
            target: this.id(e.target),
            from: pending.from,
            afterAdrenaline: true,
          },
          e.time,
          0,
          pending.line,
        )
        return
      }
      case 'shot': {
        const actor = this.id(e.seat),
          target = this.id(e.target)
        check(e.kind === 'live' || e.kind === 'blank', '缺少出弹结果')
        const gap = remaining(r) - 1 - e.left
        if (gap < 0) return // duplicate or stale result, never rewind
        check(Number.isInteger(e.left) && e.left >= 0, '剩余数量无效')
        this.pending = undefined
        this.skipped = new Set(r.players.flatMap((p, i) => (p.skip ? [i] : [])))
        this.actor(actor)
        r.doubled = e.double
        const line = this.act({ type: 'shot', target, kind: e.kind }, e.time, gap)
        if (gap) line.text += ' · 补记 ' + gap + ' 发未知'
        if (this.seats[0] === this.own) this.issue = ''
        this.healthTarget = e.kind === 'live' ? { id: target } : undefined
        this.stats.shots++
        return
      }
      case 'pass':
        this.pending = undefined
        this.healthTarget = undefined
        this.actor(this.nextSeat(r, e.next))
        this.skipped.clear()
        return
      case 'turn': {
        this.pending = undefined
        this.healthTarget = undefined
        if (e.winner >= 0) {
          this.ended = true
          return
        }
        this.waiting = e.empty
        if (e.empty) {
          if (remaining(r)) {
            v.log.push({
              time: e.time,
              stage: r.stage,
              icon: 'turn',
              text: '本轮已空 · 补记 ' + remaining(r) + ' 发未知',
            })
            while (remaining(r)) r.slots[r.index++].used = 'unknown'
            r.doubled = false
            if (this.seats[0] === this.own) this.issue = ''
          }
          return
        }
        // The game's announced next seat is before jammer skips are applied.
        const next = e.pass ? this.nextSeat(r, e.next) : this.id(e.from)
        this.skipped.clear()
        this.actor(next)
        check(remaining(r), '缺少装填记录')
        return
      }
    }
  }
  apply(e: Event) {
    // Show a broadcast only while the load is empty. Never commit a preview
    // to the event history, inventory, skip state or count of confirmed loads.
    if (e.type === 'loading') {
      if (this.fresh || this.ended || !this.view || remaining(this.view.round)) return
      const view = structuredClone(this.view)
      const first = this.seats.indexOf(e.first)
      if (!view.round.players[first]) return
      try {
        const line = step(view.round, { type: 'load', live: e.live, blank: e.blank, first }, '', true)
        view.log.push({ ...line, text: '装填中 · ' + e.live + ' 实 / ' + e.blank + ' 空' })
        this.preview = view
      } catch {
        /* Ignore an invalid preview and wait for the confirmed event. */
      }
      return
    }
    this.preview = undefined
    try {
      this.handle(e)
    } catch (err) {
      // Reject only the bad observation. Keep processing the same load.
      const message = (err as Error).message
      this.view?.log.push({
        time: e.time,
        stage: this.view.round.stage,
        icon: 'edit',
        text: '已跳过异常记录 · ' + message,
      })
      if (!this.view || ['round', 'shot', 'load', 'turn'].includes(e.type)) this.issue = message
    }
  }
  get phase() {
    if (!this.view) return '等开局'
    if (this.ended) return '已结束'
    if (this.preview) return '装填中'
    if (this.issue) return '需核对'
    if (this.warning) return '部分同步'
    if (this.waiting || !remaining(this.view.round)) return '待装填'
    return '同步中'
  }
  snapshot(): View | undefined {
    if (!this.view) return
    return structuredClone(this.preview ?? this.view)
  }
}
