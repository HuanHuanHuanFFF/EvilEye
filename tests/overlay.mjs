import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 332, height: 215 }, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.setDefaultTimeout(2300)
await page.addInitScript(() => {
  const callbacks = new Set()
  window.sendHud = (data) => callbacks.forEach((cb) => cb({ data }))
  window.out = []
  Object.defineProperty(window.chrome, 'webview', {
    value: {
      postMessage(data) {
        window.out.push(data)
        if (data === 'flush:get') queueMicrotask(() => window.sendHud('flush|on'))
      },
      addEventListener(name, callback) {
        callbacks.add(callback)
      },
      removeEventListener(name, callback) {
        callbacks.delete(callback)
      },
    },
  })
})
const send = (msg) => page.evaluate((msg) => window.sendHud(msg), msg)
const view = (width, height) => page.setViewportSize({ width, height })
const checkDirection = async (clockwise) => {
  const arrow = page.locator('.hud-direction')
  assert.equal(await arrow.count(), 1)
  assert.equal(await arrow.isVisible(), true)
  assert.equal(
    await arrow.getAttribute('aria-label'),
    clockwise ? '轮转方向：顺时针' : '轮转方向：逆时针',
  )
  assert.equal(await arrow.locator(clockwise ? '.lucide-rotate-cw' : '.lucide-rotate-ccw').count(), 1)
  assert.equal(await page.locator('.hud-head .hud-direction').count(), 0)
}
const seat = (side) => page.locator('.hud-players [data-seat=' + side + ']')
const inspect = async (name) => {
  await page.waitForTimeout(160)
  const box = await page.locator('.hud-frame').boundingBox()
  await view(Math.round(box.width), Math.ceil(box.height))
  await page.locator('.hud-frame').screenshot({ path: '.cache/' + name + '.png' })
  const clipped = await page
    .locator(
      '.hud-frame,.hud-queue,.hud-players,.hud-players button,.hud-head,.hud-actions,.probabilities,.mini-row',
    )
    .evaluateAll((elements) =>
      elements
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
    )
  assert.deepEqual(clipped, [], name + ' overflows ' + JSON.stringify(clipped))
}
try {
  await page.goto(pathToFileURL('dist/index.html').href)
  await page.locator('.hud-frame').waitFor()
  await page.waitForFunction(() => document.querySelector('.hud-head .emblem')?.naturalWidth > 0)
  await send('overlay|1|2560|1440|0|1|')
  await inspect('hud')
  assert.equal(await seat('bottom').locator('.seat-name').innerText(), '我')
  assert.equal(await seat('bottom').getAttribute('aria-current'), 'step')
  await checkDirection(true)
  assert.equal(await page.locator('.probabilities b.live').textContent(), '60%')
  await page.locator('.h-live').click()
  assert.equal(await page.locator('.probabilities b.live').textContent(), '50%')
  await page.locator('.h-box').click()
  await inspect('hudtray')
  await page.locator('.hud-items [aria-label=遥控器]').click()
  await checkDirection(false)
  await page.locator('.hud-head [title=撤销]').click()
  await checkDirection(true)
  await page.locator('.hud-items [aria-label=放大镜]').click()
  await view(394, 375)
  await page.getByText('仅对方知道', { exact: true }).click()
  await view(332, 312)
  await inspect('hudmid')
  await page.locator('.h-box').click()
  await page.locator('.hud-head [title=收起为悬浮条]').click()
  await view(264, 54)
  await inspect('hudtiny')
  await checkDirection(true)
  await send('command|target')
  await send('command|blank')
  await send('overlay|1|2560|1440|1|1|')
  await inspect('hudlocked')
  assert.match(await page.locator('.locked-note').innerText(), /Ctrl\+Alt\+F8.*悬停 1 秒/)
  assert.ok((await page.locator('.locked-note').boundingBox()).height < 25)
  await send('overlay|1|2560|1440|0|1|')
  await page.getByLabel('展开悬浮窗').click()
  await view(332, 215)
  assert.equal(await page.locator('.probabilities b.live').textContent(), '66.7%')
  await page.locator('.hud-head [title=悬浮设置]').click()
  await view(394, 616)
  await page.screenshot({ path: '.cache/hudconfig.png' })
  await page.getByText('左下', { exact: true }).click()
  await page.getByLabel('相对大小').fill('115')
  await page.getByLabel('不透明度').fill('85')
  await page.getByText('完成', { exact: true }).click()
  await view(332, 220)
  await page.waitForFunction(() =>
    window.out.some((s) => s.startsWith('hud|hud|') && s.endsWith('115|85|1|0|1000')),
  )
  await send('placement|315|421')
  await page.waitForFunction(() => window.out.at(-1).endsWith('315|421'))
  await page.reload()
  await page.waitForFunction(() => window.out.at(-1)?.endsWith('115|85|1|315|421'))
  await page.locator('.hud-round').click()
  await view(394, 616)
  await page.getByLabel('实弹增加').click()
  await page.getByLabel('空弹增加').click()
  await page.getByLabel('空弹增加').click()
  await page.getByText('确认装填 · 8 发', { exact: true }).click()
  await view(332, 218)
  await page.locator('.h-box').click()
  await page.locator('.hud-items [aria-label=手锯]').click()
  await page.locator('.hud-items [aria-label=逆转器]').click()
  await page.locator('.h-box').click()
  await inspect('hudeight')
  await page.locator('.hud-head [title=完整面板]').click()
  await view(1260, 920)
  await page.locator('.gauge-number').waitFor()
  assert.equal(await page.locator('.gauge-number b').textContent(), '50%')
  await page.locator('.float-entry').click()
  await view(332, 216)
  await page.locator('.hud-head').waitFor()
  assert.equal(await page.locator('.hud-queue button').count(), 8)
  const batch = {
    reset: true,
    status: 'live',
    events: [
      {
        type: 'round',
        time: '18:12:01',
        me: 0,
        first: 1,
        round: 0,
        hp: 4,
        roster: ['自己', '北辰', '小满', '阿洛'].map((name, seat) => ({ name, seat })),
        present: [0, 1, 2, 3],
      },
      { type: 'load', time: '18:12:02', first: 1, live: 3, blank: 2 },
      { type: 'shot', time: '18:12:03', seat: 1, target: 0, kind: 'blank', double: false, left: 4 },
    ],
  }
  await send('feed|' + JSON.stringify(batch))
  await page.locator('.hud-recent').waitFor()
  assert.equal(await page.locator('.hud-head .sync-button').innerText(), '同步中')
  await send('command|live')
  await page.keyboard.press('a')
  await inspect('autolive')
  assert.equal(await seat('top').getAttribute('aria-current'), 'step')
  assert.equal((await page.locator('.hud-frame').boundingBox()).height, 212)
  assert.equal(await page.locator('.probabilities b.live').innerText(), '75%')
  const append = (...events) =>
    send(
      'feed|' +
        JSON.stringify({ status: 'live', events: events.map((e) => ({ time: '18:12:04', ...e })) }),
    )
  const queue = page.locator('.hud-queue button:not(.spent)')
  const spent = page.locator('.hud-queue button.spent')
  const offsets = [
    {
      ...batch.events[0],
      me: 2,
      first: 1,
      hp: 10,
      roster: ['小满', '阿洛', '自己', '北辰'].map((name, seat) => ({ name, seat })),
    },
    { ...batch.events[1], first: 1 },
  ]
  await append(
    ...offsets,
    { type: 'grab', seat: 1, id: 3 },
    { type: 'place', seat: 1, cell: 3 },
    { type: 'item', id: 3, seat: 1, owner: 1, cell: 3, steal: false },
    { type: 'secondary', id: 3, seat: 1, target: 2 },
  )
  await seat('bottom').locator('.seat-skip').waitFor()
  await inspect('seats-skipped')
  assert.equal(await seat('bottom').evaluate((el) => getComputedStyle(el).filter), 'grayscale(1)')
  assert.equal(await seat('right').getAttribute('aria-current'), 'step')
  const center = await page.locator('.hud-players .hud-direction').boundingBox()
  for (const [side, name] of Object.entries({
    bottom: '我',
    left: '北辰',
    right: '阿洛',
    top: '小满',
  })) {
    const button = seat(side)
    assert.equal(await button.locator('.seat-name').innerText(), name)
    const b = await button.boundingBox()
    const dx = b.x + b.width / 2 - (center.x + center.width / 2)
    const dy = b.y + b.height / 2 - (center.y + center.height / 2)
    assert(
      {
        left: dx < 0 && dy === 0,
        right: dx > 0 && dy === 0,
        top: dy < 0 && dx === 0,
        bottom: dy > 0 && dx === 0,
      }[side],
    )
  }
  await append(
    { type: 'shot', seat: 1, target: 0, kind: 'blank', double: false, left: 4 },
    { type: 'turn', next: 2, from: 1, winner: -1, empty: false, pass: true },
  )
  await page.locator('.hud-players [data-seat=left].on').waitFor()
  assert.equal(await page.locator('.hud-players .skipped').count(), 0)
  await append({ ...offsets[0], first: 3, roster: [], present: [0, 2, 3] }, { ...offsets[1], first: 3 })
  await seat('right').waitFor({ state: 'detached' })
  assert.equal(await seat('top').count(), 1)
  await append({ ...offsets[0], first: 2, roster: [], present: [0, 2] }, { ...offsets[1], first: 2 })
  await seat('left').waitFor({ state: 'detached' })
  assert.equal(await seat('top').count(), 1)
  assert.equal(await seat('bottom').count(), 1)
  await send('feed|' + JSON.stringify(batch))
  await seat('left').waitFor()
  console.log(
    'PASS  relative seat geometry, active/skip status, consumed skip, sparse and two-player tables',
  )
  await checkDirection(true)
  await append(
    { type: 'grab', seat: 0, id: 10 },
    { type: 'place', seat: 0, cell: 4 },
    { type: 'item', id: 10, seat: 0, owner: 0, cell: 4, steal: false },
  )
  await page
    .locator('.hud-recent')
    .getByText(/逆时针/)
    .waitFor()
  await checkDirection(false)
  await inspect('direction-left')
  await page.locator('.hud-head [title=收起为悬浮条]').click()
  await view(264, 54)
  await inspect('direction-mini')
  await checkDirection(false)
  await page.getByLabel('展开悬浮窗').click()
  await view(332, 216)
  await append(
    { type: 'grab', seat: 0, id: 3 },
    { type: 'place', seat: 0, cell: 3 },
    { type: 'item', id: 3, seat: 0, owner: 0, cell: 3, steal: false },
    { type: 'secondary', id: 3, seat: 0, target: 3 },
    { type: 'grab', seat: 0, id: 6 },
    { type: 'place', seat: 0, cell: 1 },
    { type: 'item', id: 6, seat: 0, owner: 0, cell: 1, steal: false, offset: 3, kind: 'live' },
  )
  await page
    .locator('.hud-recent')
    .getByText(/第 3 发实弹/)
    .waitFor()
  assert.equal(await queue.count(), 4)
  assert.equal(await spent.count(), 1)
  assert.match(await spent.first().innerText(), /^空$/)
  assert.match(await queue.first().innerText(), /^1/)
  await spent.first().click()
  await page.getByRole('heading', { name: '原第 1 发', exact: true }).waitFor()
  await page.getByLabel('关闭', { exact: true }).click()
  assert.match(await queue.nth(2).innerText(), /3\s*实/)
  assert.match(await queue.nth(2).getAttribute('title'), /^第 3 发/)
  await inspect('phone-live')
  assert.equal(await seat('right').locator('.seat-skip').innerText(), '停')
  assert.equal(await seat('bottom').getAttribute('aria-current'), 'step')
  await checkDirection(false)
  await queue.nth(2).click()
  await page.getByRole('heading', { name: '第 3 发', exact: true }).waitFor()
  await page.getByLabel('关闭', { exact: true }).click()
  await page.locator('.hud-head [title=完整面板]').click()
  await view(1260, 920)
  assert.equal(await page.locator('.slots .slot').count(), 5)
  assert.equal(await page.locator('.slots .slot.spent.blank small').innerText(), '已用')
  assert.equal(await page.locator('.slots .slot.live small').innerText(), '03')
  await page.locator('.float-entry').click()
  await view(332, 220)
  await append(
    { type: 'grab', seat: 0, id: 5 },
    { type: 'place', seat: 0, cell: 2 },
    { type: 'item', id: 5, seat: 0, owner: 0, cell: 2, steal: false, kind: 'live' },
  )
  await page.locator('.hud-queue .spent.live').waitFor()
  assert.equal(await spent.count(), 2)
  assert.match(await spent.nth(1).getAttribute('title'), /啤酒/)
  assert.match(await queue.nth(1).innerText(), /2\s*实/)
  await append({ type: 'shot', seat: 0, target: 1, double: false, kind: 'blank', left: 2 })
  await page.locator('.hud-queue .now.live').waitFor()
  assert.equal(await seat('top').getAttribute('aria-current'), 'step')
  assert.equal(await seat('right').locator('.seat-skip').count(), 0)
  assert.equal(await page.locator('.probabilities b.live').innerText(), '100%')
  await inspect('history-live')
  await append(
    { type: 'shot', seat: 1, target: 0, double: false, kind: 'live', left: 1 },
    { type: 'shot', seat: 0, target: 1, double: false, kind: 'live', left: 0 },
  )
  await spent.nth(4).waitFor()
  assert.equal(await queue.count(), 0)
  assert.equal(await spent.count(), 5)
  await append({ type: 'load', live: 1, blank: 2, first: 1 })
  await page.locator('.hud-queue .now').waitFor()
  assert.equal(await spent.count(), 0)
  assert.equal(await queue.count(), 3)
  await checkDirection(false)
  console.log(
    'PASS  spent shots and beer stay in place until reload, remaining numbers follow the phone',
  )
  await append(
    { type: 'load', first: 2, live: 2, blank: 3 },
    { type: 'grab', seat: 0, id: 3 },
    { type: 'place', seat: 0, cell: 0 },
    { type: 'grab', seat: 0, id: 9 },
    { type: 'place', seat: 0, cell: 1 },
    { type: 'shot', seat: 2, target: 1, kind: 'blank', double: true, left: 4 },
    { type: 'item', id: 3, seat: 1, owner: 0, cell: 1, steal: true },
  )
  await page
    .locator('.hud-recent')
    .getByText(/干扰器/)
    .waitFor()
  assert.equal(await page.locator('.hud-remaining').innerText(), '4/5')
  assert.equal(await page.locator('.probabilities b.live').innerText(), '50%')
  assert.equal(await page.locator('.hud-head .sync-button').innerText(), '同步中')
  await inspect('inventory-recovery')
  await append(
    { type: 'leave', seat: 1 },
    { type: 'pass', next: 0 },
    { type: 'shot', seat: 0, target: 0, kind: 'live', double: false, left: 2 },
  )
  await page.locator('.hud-head .sync-button').filter({ hasText: '部分同步' }).waitFor()
  assert.equal(await spent.count(), 3)
  assert.equal(await queue.count(), 2)
  assert.equal(await page.locator('.probabilities b.live').innerText(), '—')
  await inspect('gap-recovery')
  await append({ type: 'shot', seat: 2, target: 0, kind: 'live', double: false, left: 1 })
  await page.locator('.hud-queue .now.blank').waitFor()
  assert.equal(await page.locator('.hud-head .sync-button').innerText(), '同步中')
  console.log('PASS  shifted item cell, disconnect, partial sync and same-load recovery')
  await send('feed|' + JSON.stringify({ ...batch, events: [batch.events[0]] }))
  await append({ type: 'loading', live: 4, blank: 2, first: 1 })
  await page.locator('.hud-head .sync-button').filter({ hasText: '装填中' }).waitFor()
  await checkDirection(true)
  console.log('PASS  HUD and mini turn direction, manual undo, remote, reload and new round')
  assert.equal(await page.locator('.probabilities .live strong').innerText(), '4')
  assert.equal(await queue.count(), 6)
  await append({ type: 'load', live: 4, blank: 2, first: 1 })
  await page.locator('.hud-head .sync-button').filter({ hasText: '同步中' }).waitFor()
  assert.match(await page.locator('.hud-round').innerText(), /1 轮/)
  console.log(
    'PASS  first load preview, one confirmed round, phone position after shot, beer and shot in HUD and full panel',
  )
  await append(
    { ...batch.events[0], hp: 1 },
    { type: 'leave', seat: 2 },
    { type: 'load', first: 0, live: 1, blank: 0 },
    { type: 'shot', seat: 0, target: 1, kind: 'live', double: false, left: 0 },
    { type: 'turn', from: 0, next: 3, winner: -1, empty: true, pass: true },
    { type: 'load', first: 3, live: 5, blank: 4 },
    { type: 'leave', seat: 1 },
  )
  await queue.nth(8).waitFor()
  await inspect('nine-after-elimination')
  assert.equal(await page.locator('.probabilities b.live').innerText(), '55.6%')
  assert.equal(await page.locator('.hud-head .sync-button').innerText(), '同步中')
  await append(
    { type: 'shot', seat: 3, target: 0, kind: 'live', double: false, left: 8 },
    { type: 'turn', from: 3, next: 0, winner: -1, empty: false, pass: true },
  )
  await page.locator('.hud-recent b').filter({ hasText: '轮到我' }).waitFor()
  await page.locator('.hud-head [title=完整面板]').click()
  await view(1260, 920)
  assert.doesNotMatch(await page.locator('.auto-line').innerText(), /本局结束/)
  await append({ type: 'turn', from: 3, next: 3, winner: 3, empty: false, pass: true })
  await page.locator('.auto-line').filter({ hasText: '本局结束' }).waitFor()
  await page.locator('.float-entry').click()
  await view(332, 220)
  await append({ ...batch.events[0] }, { type: 'load', first: 0, live: 6, blank: 6 })
  await queue.nth(11).waitFor()
  await inspect('twelve-load')
  console.log(
    'PASS  elimination, disconnect, 9-slot load, continued play at zero HP, confirmed winner, 12-slot layout',
  )
  await send('feed|' + JSON.stringify(batch))
  await page.locator('.hud-head .sync-button').click()
  await view(394, 590)
  await page.getByText('关闭逐行写入', { exact: true }).click()
  assert.equal(await page.evaluate(() => window.out.includes('flush:off')), true)
  await send('flush|off')
  await page.getByText('开启逐行写入', { exact: true }).click()
  assert.equal(await page.evaluate(() => window.out.includes('flush:on')), true)
  await send('flush|on')
  await page.screenshot({ path: '.cache/feed-detail.png' })
  await page.getByText('切回手动记录', { exact: true }).click()
  assert.equal(await page.locator('.hud-queue button').count(), 8)
  await page.locator('.hud-head .sync-button').click()
  await page.getByText('回放最近日志', { exact: true }).click()
  await send('feed|' + JSON.stringify({ ...batch, status: 'review' }))
  await page.waitForFunction(() => document.querySelector('.hud-head .sync-button').innerText === '回放')
  await page.locator('.hud-head .sync-button').click()
  await page.getByText('用当前局面替换手动记录并接管', { exact: true }).click()
  await view(332, 214)
  await page.locator('.h-live').click()
  assert.equal(await page.locator('.probabilities b.live').innerText(), '66.7%')
  await page.locator('.hud-head [title=撤销]').click()
  assert.equal(await page.locator('.probabilities b.live').innerText(), '75%')
  assert.match(await page.title(), /^EvilEye/)
  await page.evaluate(() => {
    for (const key of ['match', 'overlay', 'log-mode', 'signatures']) {
      const name = 'evileye.' + key + '.v1'
      const value = key === 'signatures' ? '[]' : localStorage.getItem(name)
      if (!value) throw new Error('Missing test setting ' + name)
      localStorage.setItem('roundwatch.' + key + '.v1', key === 'match' ? '{}' : value)
      if (key !== 'signatures') localStorage.setItem('evilledger.' + key + '.v1', value)
      localStorage.removeItem(name)
    }
  })
  await page.reload()
  await page.locator('.hud-head .sync-button').filter({ hasText: '手动' }).waitFor()
  assert.equal(await page.locator('.probabilities b.live').innerText(), '75%')
  assert.equal(await page.evaluate(() => localStorage.getItem('evileye.signatures.v1')), '[]')
  await page.locator('.h-live').click()
  await page.reload()
  await page.locator('.hud-head').waitFor()
  assert.equal(await page.locator('.probabilities b.live').innerText(), '66.7%')
  console.log('PASS  EvilEye title, legacy settings import and precedence of new data')
  console.log(
    'PASS  automatic mode, duplicate-key protection, returning to manual data, review, handover and undo',
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS  HUD recording, player information, mini mode, command routing, saved size/opacity/placement, reload, 8 slots and full dashboard return',
  )
} finally {
  await browser.close()
}
