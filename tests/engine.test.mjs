import test from 'node:test'
import assert from 'node:assert/strict'
import { create, commit, replay, defaults, forecast, insight, kindAt } from '../src/engine.ts'
const use = (item, extra = {}) => ({ type: 'use', item, ...extra })
const shot = (kind, target = 0) => ({ type: 'shot', target, kind })
const turn = (id) => ({ type: 'turn', id })
const start = (...actions) => actions.reduce(commit, create())
const state = (...actions) => replay(start(...actions)).round
const mark = (position, kind, publicInfo = false) => ({
  type: 'mark',
  position,
  kind,
  public: publicInfo,
})

test('three live, two blanks, phone reveals a future blank', () => {
  const r = state(use('phone', { position: 3, kind: 'blank' }))
  assert.equal(forecast(r).next, 0.75)
  assert.equal(forecast(r, true).next, 0.6)
  assert.equal(forecast(r).cases, 4)
  assert.equal(insight(r, 1).level, 'none')
})
test('inversion changes probability, observation afterwards constrains original totals', () => {
  const inv = use('inverter')
  assert.equal(forecast(state(inv)).next, 0.4)
  assert.deepEqual(forecast(state(inv)).totals, [2, 4])
  assert.equal(forecast(state(inv, inv)).next, 0.6)
  const r = state(inv, use('glass', { kind: 'live' }), shot('live', 2))
  assert.equal(forecast(r).next, 0.75)
  assert.equal(r.players[2].hp, 3)
  assert.equal(kindAt(r.slots[0]), 'live')
})
test('reject contradictory reports without damaging the saved game', () => {
  const m = start(shot('blank'), shot('blank'))
  assert.throws(() => replay(commit(m, shot('blank'))), /冲突/)
  assert.equal(forecast(replay(m).round).next, 1)
  assert.throws(() => state(mark(0, 'live'), use('inverter'), shot('live')), /不同/)
})
test('private opponent knowledge survives inversion but expires after revealed result', () => {
  const a = [turn(1), use('glass'), use('inverter')]
  assert.equal(insight(state(...a), 1).level, 'yes')
  assert.equal(forecast(state(...a)).next, 0.4)
  assert.equal(insight(state(...a, use('beer', { kind: 'live' })), 1).level, 'none')
})
test('unseen discard is marginalized and can later be filled in', () => {
  const a = [use('beer')]
  assert.equal(forecast(state(...a)).next, 0.6)
  assert.deepEqual(forecast(state(...a)).totals, [2, 3])
  assert.equal(forecast(state(...a, mark(0, 'live', true))).next, 0.5)
  assert.equal(state(...a).active, 0)
})
test('unknown opponent phone position gives possibility, not private data', () => {
  const a = [turn(1), use('phone')]
  assert.deepEqual(insight(state(...a), 1).possible, [2, 3, 4])
  const r = state(...a, shot('live', 0), shot('blank', 1))
  assert.equal(insight(r, 1).level, 'maybe')
  assert.equal(forecast(r).next, 2 / 3)
  assert.throws(() => state(use('phone', { position: 1, kind: 'live' })), /第 3/)
})
test('phone with 3 left has a unique position, fewer gives no information', () => {
  const a = [shot('live'), shot('blank', 1), turn(1), use('phone'), shot('blank'), shot('live')]
  assert.equal(insight(state(...a), 1).level, 'yes')
  const r = state(shot('live'), shot('blank'), shot('blank'), use('phone'))
  assert.equal(r.players[r.active].calls.length, 0)
})
test('remote, jammer, blank self turn and double damage interact', () => {
  const a = [use('remote'), use('jammer', { target: 3 }), use('saw'), shot('blank')]
  assert.equal(state(...a).active, 0)
  assert.equal(state(...a).doubled, false)
  const r = state(...a, use('saw'), shot('live', 1))
  assert.equal(r.active, 2)
  assert.equal(r.players[3].skip, false)
  assert.equal(r.players[1].hp, 2)
})
test('stolen item is consumed immediately and health is capped', () => {
  const m = start(
    { type: 'edit', id: 1, name: 'A', bag: { med: 1 } },
    { type: 'edit', id: 0, name: '我', bag: { adrenaline: 1 } },
    { type: 'hp', id: 0, delta: -1 },
    use('med', { from: 1, heal: true }),
  )
  const { round, log } = replay(m)
  assert.equal(round.players[0].hp, 4)
  assert.equal(round.players[1].bag.med, 0)
  assert.equal(round.players[0].bag.adrenaline, 0)
  assert.match(log.at(-1).text, /肾上腺素.*过期药品/)
  assert.equal(replay({ ...m, cursor: 3 }).round.players[1].bag.med, 1)
})
test('healing, death, next player and reload keep appropriate state', () => {
  const m = [
    use('med', { heal: false }),
    use('smoke'),
    use('med', { heal: false }),
    use('glass', { kind: 'blank' }),
    { type: 'load', live: 1, blank: 1, first: 1 },
  ]
  const r = state(...m)
  assert.equal(r.players[0].hp, 3)
  assert.equal(r.players[0].seen.length, 0)
  assert.equal(r.active, 1)
  assert.equal(forecast(r).next, 0.5)
  const last = replay(commit(create({ ...defaults, max: 1 }), use('med', { heal: false }))).round
  assert.equal(last.active, 1)
  assert.equal(last.players[0].hp, 0)
})
test('undo, redo and branch', () => {
  const m = start(use('glass', { kind: 'live' }), shot('live', 3))
  const undo = { ...m, cursor: 1 }
  assert.equal(replay(undo).round.players[3].hp, 4)
  assert.equal(replay({ ...undo, cursor: 2 }).round.players[3].hp, 3)
  assert.equal(replay(commit(undo, use('inverter'))).round.players[3].hp, 4)
  assert.equal(forecast(replay(commit(undo, use('inverter'))).round).next, 0)
})

test('opponent beliefs are sets of conditional odds without leaking our observations', () => {
  const call = [turn(1), use('phone')]
  assert.deepEqual(insight(state(...call), 1).beliefs, [0.5, 0.75])
  assert.deepEqual(insight(state(...call, mark(0, 'live')), 1).beliefs, [0.5, 0.75])
  assert.deepEqual(insight(state(...call, use('inverter')), 1).beliefs, [0.25, 0.5])
  assert.deepEqual(insight(state(turn(1), use('glass')), 1).beliefs, [0, 1])
  assert.deepEqual(insight(state(turn(1), use('glass'), mark(0, 'live')), 1).beliefs, [1])
  assert.deepEqual(insight(state(mark(0, 'blank')), 2).beliefs, [0.6])
})
