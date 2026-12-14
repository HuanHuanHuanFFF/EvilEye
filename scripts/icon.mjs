// Build the web, documentation and Windows icons from the transparent master.
import { chromium } from 'playwright-core'
import { readFile, writeFile } from 'node:fs/promises'

const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const source = 'data:image/png;base64,' + (await readFile('src/eye.png')).toString('base64')
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const frames = []
try {
  const page = await browser.newPage()
  await page.setContent('<img id="source" src="' + source + '">')
  for (const size of sizes) {
    const { pixels, png } = await page.evaluate(async (size) => {
      const img = document.getElementById('source')
      await img.decode()
      if (img.naturalWidth !== img.naturalHeight) throw Error('Square icon required')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, size, size)
      return size >= 96
        ? { png: canvas.toDataURL().split(',')[1] }
        : { pixels: [...ctx.getImageData(0, 0, size, size).data] }
    }, size)
    if (png) {
      const frame = Buffer.from(png, 'base64')
      if (size === 96) await writeFile('src/eye-ui.png', frame)
      if (size === 256) await writeFile('docs/icon.png', frame)
      frames.push(frame)
    } else {
      frames.push(bitmap(size, pixels))
    }
  }
} finally {
  await browser.close()
}

// ICO stores small images as bottom-up BGRA DIBs followed by a one-bit transparency mask.
function bitmap(size, pixels) {
  const stride = Math.ceil(size / 32) * 4
  const mask = 40 + 4 * size * size
  const frame = Buffer.alloc(mask + stride * size)
  frame.writeUInt32LE(40)
  frame.writeUInt32LE(size, 4)
  frame.writeUInt32LE(2 * size, 8)
  frame.writeUInt16LE(1, 12)
  frame.writeUInt16LE(32, 14)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const start = ((size - y - 1) * size + x) * 4
      const [r, g, b, a] = pixels.slice(start, start + 4)
      frame.set([b, g, r, a], 40 + 4 * (y * size + x))
      if (!a) frame[mask + y * stride + (x >> 3)] |= 128 >> (x % 8)
    }
  }
  return frame
}

const directory = Buffer.alloc(6 + 16 * sizes.length)
directory.writeUInt16LE(1, 2)
directory.writeUInt16LE(sizes.length, 4)
let offset = directory.length
for (const [i, frame] of frames.entries()) {
  const entry = 6 + i * 16
  directory[entry] = directory[entry + 1] = sizes[i] % 256
  directory.writeUInt16LE(1, entry + 4)
  directory.writeUInt16LE(32, entry + 6)
  directory.writeUInt32LE(frame.length, entry + 8)
  directory.writeUInt32LE(offset, entry + 12)
  offset += frame.length
}
await writeFile('desktop/EvilEye.ico', Buffer.concat([directory, ...frames]))
