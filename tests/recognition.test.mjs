import assert from 'node:assert/strict'
import test from 'node:test'
import { detect, recognizeNames, train } from '../src/recognition.ts'
import { keys, items } from '../src/engine.ts'
test('all ten names in Mandarin and English with OCR spacing', () => {
  for (const k of keys) assert.deepEqual(recognizeNames([...items[k][0]].join(' ')), [k])
  assert.deepEqual(
    recognizeNames(
      'MAGNiFYING G LASS / Burner Phone BEER inverter HAND SAW cigarette pack EXPIRED medicine adrenaline jammer remote',
    ),
    keys,
  )
  assert.deepEqual(recognizeNames('剩余 3 发 4 HP'), [])
})
test('a learned item can move, change brightness, and be found again', () => {
  const f = { width: 160, height: 100, gray: new Float32Array(16000) }
  const g = { ...f, gray: new Float32Array(16000) }
  for (let y = 0; y < 30; y++)
    for (let x = 0; x < 30; x++) {
      const c = (x * 9 + y * 7 + x * y * 23) % 153
      f.gray[(y + 8) * 160 + x + 5] = c
      g.gray[(y + 42) * 160 + x + 90] = c * 1.2 + 18
    }
  const sample = train(f, { x: 5, y: 8, w: 30, h: 30 }, 'glass')
  assert.deepEqual(detect(g, [sample]), ['glass'])
  assert.deepEqual(detect({ ...f, gray: new Float32Array(16000) }, [sample]), [])
  assert.throws(() => train(g, { x: 0, y: 0, w: 20, h: 20 }, 'inverter'), /缺少细节/)
})
