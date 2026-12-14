import { bagSize, create, init, nextPlayer, remaining, step } from './engine.ts'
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
  | { type: 'leave'; seat: number }
  | { type: 'health'; hp: number }
)
export type FeedState = 'waiting' | 'starting' | 'live' | 'review' | 'error' | 'missing'
export type Batch = { status: FeedState; events: Event[]; reset?: boolean }
type View = { round: Round; log: Line[] }
type Pending = { id: number; actor: number; from?: number }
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
  warning = ''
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
    if (this.seats[0] !== this.own) this.warning = '未确定我的座位，私有提示已忽略'
  }
  private reset() {
    this.held.clear()
    this.cells.clear()
    this.skipped.clear()
    this.pending = undefined
    this.healthTarget = undefined
    this.warning = ''
    this.fresh = true
  }
  private id(seat: number) {
    const i = this.seats.indexOf(seat)
    check(i >= 0, '座位缺失，等待下一局')
    return i
  }
  private act(action: Action, time: string) {
    const v = this.view!
    // A rejected observation must not leave a partially changed load.
    const candidate = structuredClone(v.round)
    const line = step(candidate, action, time, true)
    v.round = candidate
    v.log.push(line)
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
  private consume(actor: number, key: Item) {
    const bag = this.view!.round.players[actor].bag
    if (bag[key]) bag[key]!--
  }
  private item(e: Extract<Event, { type: 'item' }>) {
    const v = this.view!,
      r = v.round
    const actor = this.id(e.seat),
      owner = this.id(e.owner)
    const k = itemFor[e.id]
    const cell = e.owner + '/' + e.cell
    check(k, '出现未验证的道具编号 ' + e.id)
    if (!k) return
    check(this.cells.get(cell) === e.id, '道具栏与日志不一致')
    this.cells.delete(cell)
    this.actor(actor)
    this.stats.uses++
    const from = e.steal ? owner : undefined
    if (k === 'adrenaline') {
      this.consume(actor, k)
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
      this.pending = { id: e.id, actor, from }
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
        const bag = r.players[this.id(e.seat)].bag
        const key = e.seat + '/' + e.cell
        check(!this.cells.has(key) && bagSize(bag) < 8, '道具格重复')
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
        this.waiting = false
        this.act({ type: 'load', first, live: e.live, blank: e.blank }, e.time)
        if (this.seats[0] === this.own) this.warning = ''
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
        )
        return
      }
      case 'shot': {
        const actor = this.id(e.seat),
          target = this.id(e.target)
        check(e.kind === 'live' || e.kind === 'blank', '缺少出弹结果')
        check(e.left === remaining(r) - 1, '剩余数量不一致，暂停概率显示')
        this.skipped = new Set(r.players.flatMap((p, i) => (p.skip ? [i] : [])))
        this.actor(actor)
        r.doubled = e.double
        this.act({ type: 'shot', target, kind: e.kind }, e.time)
        this.healthTarget = e.kind === 'live' ? { id: target } : undefined
        this.stats.shots++
        return
      }
      case 'turn': {
        this.healthTarget = undefined
        if (e.winner >= 0) {
          this.ended = true
          return
        }
        this.waiting = e.empty
        check(e.empty === (remaining(r) === 0), '换手时剩余数量不一致')
        if (e.empty) return
        // The game's announced next seat is before jammer skips are applied.
        const next = e.pass ? this.nextSeat(r, e.next) : this.id(e.from)
        this.skipped.clear()
        this.actor(next)
        return
      }
    }
  }
  apply(e: Event) {
    // Show a broadcast only while the load is empty. Never commit a preview
    // to the event history, inventory, skip state or count of confirmed loads.
    if (e.type === 'loading') {
      if (this.fresh || this.ended || this.warning || !this.view || remaining(this.view.round)) return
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
      this.warning = (err as Error).message
      if (this.view && ['shot', 'load', 'item', 'malformed'].includes(e.type)) {
        const r = this.view.round
        r.live = 0
        r.slots = []
        r.index = 0
        r.players.forEach((p) => {
          p.seen = []
          p.calls = []
        })
        this.waiting = true
      }
    }
  }
  get phase() {
    if (!this.view) return '等开局'
    if (this.ended) return '已结束'
    if (this.warning) return '需核对'
    if (this.preview) return '装填中'
    if (this.waiting || !remaining(this.view.round)) return '待装填'
    return '同步中'
  }
  snapshot(): View | undefined {
    if (!this.view) return
    return structuredClone(this.preview ?? this.view)
  }
}
