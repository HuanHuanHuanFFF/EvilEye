// Run manually against completed local sessions. Never copy the source logs to a release.
import { GameTable } from '../src/live.ts'
import { forecast, insight } from '../src/engine.ts'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import assert from 'node:assert/strict'
assert(process.argv.length > 2, 'Supply one or more paths to completed logs')
const fixture = readFileSync('tests/fixture/session.txt', 'utf8')
const load = fixture.split(/\r?\n/).find((line) => line.includes('load shotgun routine'))
const early = load.replace('[10:00:05]: sorting packet:', 'sending packet with target 0:')
const path = resolve('.cache/log-tests/first-load.txt')
function checkPrefix(lines, live = true) {
  writeFileSync(path, fixture.split(load)[0] + lines)
  const json = execFileSync('.cache/log-tests/ReadLog.exe', [path, live ? '--live' : '--review'], {
    encoding: 'utf8',
  })
  assert.doesNotMatch(json, /sequence|hidden|steam_id/)
  const game = new GameTable()
  for (const e of JSON.parse(json).events) game.apply(e)
  assert.equal(game.warning, '')
  return game
}
try {
  assert.equal(checkPrefix(early).phase, '待装填')
  assert.equal(checkPrefix(early + '\n', false).phase, '待装填')
  assert.equal(checkPrefix(early.replace('"host"', '"client"') + '\n').phase, '待装填')
  const preview = checkPrefix(early + '\n')
  assert.equal(preview.phase, '装填中')
  assert.equal(preview.snapshot().round.live, 3)
  const confirmed = checkPrefix((early + '\n').repeat(3) + load + '\n')
  assert.equal(confirmed.phase, '同步中')
  assert.equal(confirmed.stats.loads, 1)
  assert.equal(confirmed.snapshot().round.stage, 1)
  const passed = checkPrefix(
    load +
      '\n' +
      '[10:00:06]: sorting packet: {"packet alias":"pass turn","sent_from":"host","socket_to_pass_turn_to":2}\n',
  )
  assert.equal(passed.seats[passed.view.round.active], 2)
  const nine = load.replace('"sequence_visible":[', '"sequence_visible":["live","live","blank",')
  assert.equal(checkPrefix(nine + '\n', false).snapshot().round.slots.length, 9)
  assert.equal(
    checkPrefix(
      nine.replace('[10:00:05]: sorting packet:', 'sending packet with target 0:') + '\n',
    ).snapshot().round.slots.length,
    9,
  )
  console.log(
    'PASS: host preview before confirmation, partial/foreign/replay ignored and duplicate sends counted once',
  )
} finally {
  unlinkSync(path)
}
for (const path of process.argv.slice(2)) {
  const output = execFileSync('.cache/log-tests/ReadLog.exe', [resolve(path)], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  assert(
    !/steam_id|active_user_id|current_shell_in_chamber|phone_verbal_index|sequence_visible|"sequence"/.test(
      output,
    ),
  )
  const events = JSON.parse(output).events
  const game = new GameTable()
  const counts = { load: 0, shot: 0, item: 0, health: 0, place: 0 }
  let mismatch = 0
  const ids = new Set()
  for (const e of events) {
    const r = game.view?.round
    if (!game.ended && r && ['shot', 'item'].includes(e.type) && game.seats[r.active] !== e.seat)
      mismatch++
    if (e.type === 'item') {
      ids.add(e.id)
      if (e.seat !== game.own && e.id !== 5) assert(!e.kind && !e.offset)
    }
    game.apply(e)
    assert(!game.warning, e.time + ' ' + e.type + ' ' + game.warning)
    if (e.type in counts) counts[e.type]++
    const next = game.view?.round
    if (next) {
      forecast(next)
      if (e.type === 'shot') assert.equal(next.slots.length - next.index, e.left)
      if (e.type === 'load') next.players.forEach((p, i) => insight(next, i))
    }
  }
  const s = game.stats
  assert.deepEqual(
    [s.loads, s.shots, s.uses, s.health, s.placed],
    [counts.load, counts.shot, counts.item, counts.health, counts.place],
  )
  assert.equal(mismatch, 0)
  assert.equal(s.corrected, 0)
  console.log('PASS: session events', s, 'distinct item IDs', ids.size, 'seat mismatches', mismatch)
}
