import test from 'node:test'
import assert from 'node:assert/strict'
import { GameTable, toManual } from '../src/live.ts'
import { commit, replay, forecast, insight, remaining } from '../src/engine.ts'
function emit(g, type, fields = {}) {
  g.apply({ type, time: '08:18:30', ...fields })
}
function start() {
  const g = new GameTable()
  emit(g, 'table')
  emit(g, 'round', {
    me: 3,
    round: 0,
    first: 1,
    hp: 4,
    present: [0, 1, 3],
    roster: [
      { seat: 1, name: '云' },
      { seat: 3, name: '晓' },
      { seat: 0, name: '青' },
    ],
  })
  emit(g, 'load', { first: 1, live: 3, blank: 2 })
  return g
}
function give(g, seat, id, cell = 0) {
  emit(g, 'grab', { id, seat })
  emit(g, 'place', { seat, cell })
}
function use(g, seat, id, extra = {}) {
  emit(g, 'item', { seat, id, owner: seat, cell: 0, steal: false, ...extra })
}
test('seat mapping survives gaps, and other private results never affect my odds', () => {
  const game = start()
  assert.deepEqual(
    game.view.round.players.map((p) => p.name),
    ['我', '青', '云'],
  )
  give(game, 1, 6)
  use(game, 1, 6, { kind: 'blank', offset: 4 })
  give(game, 1, 2)
  use(game, 1, 2, { kind: 'live' })
  const r = game.view.round
  assert.equal(forecast(r).next, 0.6)
  assert.equal(insight(r, 2).level, 'yes')
  assert.deepEqual(r.players[2].calls, [[2, 3, 4]])
  assert.equal(game.warning, '')
})
test('own phone offset moves with consumption and own inspection constrains only local view', () => {
  const g = start()
  emit(g, 'shot', { seat: 1, target: 0, kind: 'live', left: 4, double: true })
  give(g, 3, 6)
  use(g, 3, 6, { offset: 3, kind: 'blank' })
  assert.equal(g.view.round.players[1].hp, 2)
  assert.equal(forecast(g.view.round).next, 2 / 3)
  assert.equal(forecast(g.view.round, true).next, 0.5)
  assert.deepEqual(g.view.round.players[0].seen, [3])
  assert.equal(g.view.round.slots.slice(g.view.round.index)[2].raw, 'blank')
  give(g, 3, 2)
  use(g, 3, 2, { kind: 'blank' })
  assert.equal(forecast(g.view.round).next, 0)
  assert.equal(g.warning, '')
})
test('load preview is visible immediately, never commits turns, and yields to the sorted load', () => {
  const g = new GameTable()
  emit(g, 'round', { me: 0, round: 0, first: 0, hp: 4, present: [0, 1], roster: [] })
  for (let i = 0; i < 3; i++) emit(g, 'loading', { live: 4, blank: 2, first: 1 })
  assert.equal(g.phase, '装填中')
  assert.equal(forecast(g.snapshot().round).next, 2 / 3)
  assert.equal(g.stats.loads, 0)
  assert.equal(g.view.round.stage, 0)
  emit(g, 'load', { live: 3, blank: 2, first: 0 })
  emit(g, 'loading', { live: 4, blank: 2, first: 1 })
  assert.equal(g.phase, '同步中')
  assert.equal(g.stats.loads, 1)
  assert.equal(g.snapshot().round.stage, 1)
  assert.equal(forecast(g.snapshot().round).next, 0.6)
  assert.equal(g.snapshot().log.length, 2)
})
test('stealing a jammer and using it once skips the right seat', () => {
  const g = start()
  give(g, 1, 8)
  give(g, 3, 3)
  use(g, 1, 8)
  use(g, 1, 3, { steal: true, owner: 3 })
  emit(g, 'secondary', { seat: 1, id: 3, target: 3 })
  assert.equal(g.view.round.players[0].skip, true)
  assert.equal(g.view.round.players[2].bag.adrenaline, 0)
  assert.equal(g.view.round.players[0].bag.jammer, 0)
  emit(g, 'shot', { seat: 1, target: 3, kind: 'blank', left: 4, double: false })
  emit(g, 'turn', { next: 3, from: 1, pass: true, empty: false, winner: -1 })
  assert.equal(g.view.round.active, 1)
  assert.equal(g.stats.uses, 2)
  assert.equal(g.warning, '')
})
test('missing events suppress an invalid forecast, then a verified load recovers it', () => {
  const g = start()
  emit(g, 'shot', { seat: 1, target: 0, kind: 'blank', left: 2, double: false })
  assert.match(g.warning, /剩余数量/)
  assert.equal(forecast(g.view.round).next, undefined)
  emit(g, 'load', { first: 1, live: 1, blank: 2 })
  assert.equal(forecast(g.view.round).next, 1 / 3)
  assert.equal(g.phase, '同步中')
})
test('opponent eliminated then disconnected, next nine-slot load and items still sync', () => {
  const g = new GameTable()
  emit(g, 'round', { me: 1, round: 0, first: 1, hp: 1, present: [0, 1, 2, 3], roster: [] })
  emit(g, 'leave', { seat: 2 })
  emit(g, 'load', { first: 1, live: 1, blank: 0 })
  emit(g, 'shot', { seat: 1, target: 0, kind: 'live', left: 0, double: false })
  emit(g, 'turn', { next: 3, from: 1, pass: true, winner: -1, empty: true })
  emit(g, 'load', { first: 3, live: 5, blank: 4 })
  assert.equal(g.phase, '同步中')
  assert.equal(forecast(g.view.round).next, 5 / 9)
  emit(g, 'leave', { seat: 0 })
  give(g, 3, 1)
  use(g, 3, 1)
  emit(g, 'shot', { seat: 3, target: 1, kind: 'blank', left: 8, double: true })
  assert.equal(g.warning, '')
  assert.equal(g.ended, false)
  assert.equal(forecast(g.view.round).next, 5 / 8)
  assert.equal(g.view.round.players[0].hp, 1)
  assert.equal(g.stats.uses, 1)
})
test('host can continue after local elimination and give a zero-HP seat a healing turn', () => {
  const g = new GameTable()
  emit(g, 'round', { me: 2, round: 0, first: 2, hp: 2, present: [0, 1, 2, 3], roster: [] })
  emit(g, 'leave', { seat: 1 })
  emit(g, 'load', { first: 2, live: 2, blank: 0 })
  emit(g, 'shot', { seat: 2, target: 0, kind: 'live', left: 1, double: true })
  emit(g, 'shot', { seat: 3, target: 2, kind: 'live', left: 0, double: true })
  emit(g, 'turn', { next: 0, from: 3, pass: true, winner: -1, empty: true })
  emit(g, 'leave', { seat: 2 })
  emit(g, 'load', { first: 0, live: 4, blank: 4 })
  assert.equal(g.phase, '同步中')
  assert.equal(g.seats[g.view.round.active], 0)
  assert.throws(
    () => replay(commit(toManual(g.snapshot()), { type: 'use', item: 'smoke' })),
    /本局已结束/,
  )
  give(g, 0, 4)
  use(g, 0, 4)
  emit(g, 'health', { hp: 1 })
  assert.equal(g.stats.corrected, 0)
  assert.equal(g.view.round.players[g.seats.indexOf(0)].hp, 1)
  emit(g, 'shot', { seat: 0, target: 3, kind: 'live', left: 7, double: true })
  assert.equal(g.warning, '')
  assert.equal(g.stats.shots, 3)
  emit(g, 'turn', { next: 3, from: 0, pass: true, winner: 0, empty: false })
  assert.equal(g.phase, '已结束')
})
test('manual handover keeps the live snapshot isolated and supports undo', () => {
  const g = start()
  give(g, 3, 5)
  use(g, 3, 5, { kind: 'live' })
  const old = g.snapshot(),
    m = toManual(old)
  const updated = commit(m, { type: 'shot', kind: 'blank', target: 2 })
  assert.equal(remaining(replay(updated).round), 3)
  assert.equal(remaining(replay({ ...updated, cursor: 0 }).round), 4)
  assert.deepEqual(g.snapshot(), old)
})
test('a logged cigarette use alone does not imply healing, confirmed health is applied once', () => {
  const g = start()
  emit(g, 'shot', { seat: 1, target: 3, kind: 'live', left: 4, double: false })
  give(g, 3, 4)
  use(g, 3, 4)
  assert.equal(g.view.round.players[0].hp, 3)
  assert.doesNotMatch(g.view.log.at(-1).text, /\+1/)
  give(g, 3, 4)
  use(g, 3, 4)
  emit(g, 'health', { hp: 4 })
  assert.equal(g.view.round.players[0].hp, 4)
  assert.match(g.view.log.at(-1).text, /\+1 HP/)
  assert.equal(g.stats.corrected, 0)
})
test('inventory and damage are reset on a new game and public events are not carried over', () => {
  const g = start()
  give(g, 3, 1)
  emit(g, 'shot', { seat: 1, target: 3, kind: 'live', left: 4, double: true })
  emit(g, 'health', { hp: 2 })
  emit(g, 'round', { me: 3, round: 1, first: 0, hp: 3, present: [0, 3], roster: [] })
  assert.equal(g.view.round.players[0].hp, 3)
  assert.equal(g.view.round.players.length, 2)
  assert.deepEqual(g.view.round.players[0].bag, {})
  assert.equal(forecast(g.view.round).next, undefined)
  assert.equal(g.stats.corrected, 0)
})
