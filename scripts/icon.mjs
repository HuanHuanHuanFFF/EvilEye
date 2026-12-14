// Small Windows icon, generated from our pixel logo without any game assets.
import { writeFile } from 'node:fs/promises'
const side = 40,
  size = side * side * 4 + side * 8 + 40
const b = Buffer.alloc(size + 22)
b.writeUInt16LE(1, 2)
b.writeUInt16LE(1, 4)
b[6] = b[7] = side
b.writeUInt16LE(1, 10)
b.writeUInt16LE(32, 12)
b.writeUInt32LE(size, 14)
b.writeUInt32LE(22, 18)
b.writeUInt32LE(40, 22)
b.writeUInt32LE(side, 26)
b.writeUInt32LE(side * 2, 30)
b.writeUInt16LE(1, 34)
b.writeUInt16LE(32, 36)
const purple = 0xffbca2ff
for (let j = 0; j < side; j++)
  for (let i = 0; i < side; i++) {
    const x = Math.min(i, 39 - i),
      y = j
    const base =
      (y >= 3 && y < 15 && x >= 2 && x < 6) ||
      (y >= 8 && y < 20 && x >= 5 && x < 10) ||
      (y >= 11 && y < 29 && x >= 7) ||
      (y >= 8 && y < 33 && x >= 14) ||
      (y >= 6 && y < 30 && x >= 17) ||
      (y >= 27 && y < 33 && x >= 11) ||
      (y >= 30 && y < 36 && x >= 15)
    const cut =
      (x >= 10 && x < 14 && y >= 17 && y < 22) ||
      (x >= 13 && x < 18 && y >= 19 && y < 24) ||
      (x >= 15 && y >= 28 && y < 31) ||
      (x >= 18 && y >= 26 && y < 30)
    b.writeUInt32LE(base && !cut ? purple : 0xff1c1828, 62 + 4 * ((39 - j) * 40 + i))
  }
await writeFile('desktop/EvilLedger.ico', b)
