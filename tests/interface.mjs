import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { recognizeNames } from '../src/recognition.ts'
import { keys, items } from '../src/engine.ts'
await mkdir('.cache', { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 912 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(3500)
const button = (name, root = page) => root.getByRole('button', { name, exact: true })
const click = (name, root) => button(name, root).click()
const panel = page.locator('dialog')
const item = (k) => page.locator('.item').filter({ hasText: items[k][0] }).click()
const meter = async (expected) =>
  assert.equal(await page.locator('.gauge-number b').textContent(), expected + '%')
const shot = async (k, target) => {
  await page.getByLabel('目标', { exact: true }).selectOption('' + target)
  await page.locator('.actions .record.' + k).click()
}
try {
  await page.goto(pathToFileURL('dist/index.html').href)
  await meter(60)
  await page.waitForFunction(() => document.querySelector('.brand .emblem')?.naturalWidth > 0)
  await page.screenshot({ path: '.cache/start.png' })
  await item('phone')
  await click('4', panel)
  await click('空弹', panel)
  await meter(75)
  await item('inverter')
  await meter(25)
  await shot('blank', 1)
  await meter(66.7)
  await item('glass')
  await click('仅对方知道', panel)
  assert.match(await page.locator('.playing').innerText(), /已知下一发/)
  await meter(66.7)
  await page.screenshot({ path: '.cache/mid.png' })
  await item('saw')
  await shot('live', 3)
  assert.match(await page.locator('.player').nth(3).innerText(), /2\s*\/\s*4/)
  await page.reload()
  await meter(50)
  await click('撤销')
  await meter(66.7)
  await click('重做')
  await meter(50)
  await item('jammer')
  await click('玩家 4', panel)
  await item('beer')
  await click('没看清', panel)
  await page.locator('.counts .remaining').click()
  await panel.locator('.spent-list button').filter({ hasText: '啤酒退出' }).click()
  await click('实弹', panel)
  await meter(0)
  await shot('live', 1)
  await page.getByRole('alert').waitFor()
  await meter(0)
  await shot('blank', 1)
  await meter(0)
  assert.match(await page.locator('.playing').innerText(), /我/)
  await item('adrenaline')
  await click('过期药品', panel)
  await click('失去 1 HP', panel)
  await item('smoke')
  await item('remote')
  await click('道具')
  assert.match(await page.locator('.history').innerText(), /肾上腺素/)
  assert.doesNotMatch(await page.locator('.history').innerText(), /开始对局/)
  console.log('PASS  multiplayer flow, all 10 item interactions, undo/redo, persistence and conflict')
  await click('重新装填')
  await click('实弹增加', panel)
  await click('空弹增加', panel)
  await click('空弹增加', panel)
  await click('确认装填 · 8 发', panel)
  await meter(50)
  await click('玩家 2 详情')
  await click('放大镜增加', panel)
  await click('保存资料', panel)
  await click('玩家 2 玩家 2')
  await item('glass')
  await click('实弹', panel)
  await meter(100)
  await page.keyboard.press('a')
  await meter(42.9)
  await page.keyboard.press('Control+z')
  await meter(100)
  for (const width of [1280, 1080, 940, 790, 640, 482, 390, 360]) {
    await page.setViewportSize({ width, height: 880 })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'page width ' + width,
    )
    const clipped = await page
      .locator('.items,.slots,.counts,.actions,.player,.section')
      .evaluateAll((els) =>
        els
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
      )
    assert.deepEqual(clipped, [], 'overflow at ' + width + ': ' + JSON.stringify(clipped))
    if ([390, 482, 1280].includes(width))
      await page.screenshot({ path: '.cache/eight' + width + '.png', fullPage: true })
  }
  await click('新建对局')
  await click('2 人', panel)
  await click('初始血量减少', panel)
  await click('开始新局 · 8 发', panel)
  assert.equal(await page.locator('.player').count(), 2)
  await meter(50)
  console.log('PASS  reload, 8 slots, inventory, shortcuts, new game, 8 responsive widths')
  await page.setViewportSize({ width: 1200, height: 860 })
  const fixture = await browser.newPage({ viewport: { width: 660, height: 600 } })
  for (const [lang, names] of [
    [
      'en',
      [
        'Magnifying Glass',
        'Burner Phone',
        'Beer',
        'Inverter',
        'Hand Saw',
        'Cigarette Pack',
        'Expired Medicine',
        'Adrenaline',
        'Jammer',
        'Remote',
      ],
    ],
    ['zh', keys.map((k) => items[k][0])],
  ]) {
    await fixture.setContent(
      '<body style="font:700 34px/54px Microsoft YaHei UI;background:#261d1b;color:#ffedce;padding:12px">' +
        names.join('<br>') +
        '</body>',
    )
    const path = '.cache/' + lang + '.png'
    await fixture.screenshot({ path })
    const text = execFileSync(resolve('dist/EvilLedger.exe'), ['--test-ocr', path], {
      encoding: 'utf8',
      timeout: 12000,
    })
    assert.deepEqual(recognizeNames(text), keys, text)
    console.log('PASS  Windows OCR ' + lang + ' matched all 10 labels in native executable')
  }
  await fixture.setContent(
    '<body style="margin:0;background:#141318"><div style="position:absolute;left:160px;top:90px;width:110px;height:105px;border:15px solid #ffe2a1;border-radius:50%;background:#6cbad6"></div></body>',
  )
  await fixture.screenshot({ path: '.cache/shape.png' })
  await click('识别道具')
  await panel.locator('input[type=file]').setInputFiles('.cache/shape.png')
  const canvas = panel.locator('canvas')
  await canvas.waitFor()
  const bounds = await canvas.boundingBox()
  const point = (x, y) =>
    page.mouse.move(bounds.x + (bounds.width * x) / 660, bounds.y + (bounds.height * y) / 600)
  await point(150, 80)
  await page.mouse.down()
  await point(310, 235)
  await page.mouse.up()
  await click('保存框选图样')
  await panel.locator('input[type=file]').setInputFiles('.cache/shape.png')
  await click('放大镜', panel)
  await click('空弹', panel)
  await meter(0)
  // Use a synthetic video feed, never capture the operator's desktop.
  const image = await fixture.screenshot()
  await page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const feed = document.createElement('canvas')
    feed.width = 660
    feed.height = 600
    const draw = () => feed.getContext('2d').drawImage(img, 0, 0)
    draw()
    const interval = setInterval(draw, 100)
    navigator.mediaDevices.getDisplayMedia = async () => {
      const stream = feed.captureStream(10)
      window.testFeed = stream
      window.stopFixture = () => clearInterval(interval)
      return stream
    }
  }, image.toString('base64'))
  await click('识别道具')
  await click('选择游戏窗口')
  await page.locator('.choices button').waitFor()
  await click('收起并持续识别')
  await click('放大镜', page.locator('.watchbar'))
  await click('空弹', page.locator('dialog[open]'))
  assert.equal(await page.evaluate(() => window.testFeed.active), true)
  await page.locator('.watchbar button[title="停止采集"]').click()
  assert.equal(
    await page.evaluate(() => {
      window.stopFixture()
      return window.testFeed.active
    }),
    false,
  )
  assert.equal(await page.locator('.watchbar').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS  train a crop, recognize a new frame, confirm item, fold continuous scan and stop stream, no browser errors',
  )
} catch (err) {
  console.log(
    await page.evaluate(() =>
      [...document.querySelectorAll('video')].map((v) => [
        v.readyState,
        v.paused,
        v.currentTime,
        v.videoWidth,
        v.videoHeight,
      ]),
    ),
  )
  await page.screenshot({ path: '.cache/failed.png', fullPage: true })
  throw err
} finally {
  await browser.close()
}
