// Draws build/icon.png: three rail "projects", one of them running.
import { writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'

const S = 256
const px = Buffer.alloc(S * S * 4)

function roundRect(x, y, w, h, r, [cr, cg, cb]) {
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const dx = Math.max(x + r - i - 0.5, 0, i + 0.5 - (x + w - r))
      const dy = Math.max(y + r - j - 0.5, 0, j + 0.5 - (y + h - r))
      const a = Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5))
      if (!a || i + 0.5 < x || i + 0.5 > x + w || j + 0.5 < y || j + 0.5 > y + h) continue
      const o = (j * S + i) * 4
      px[o] = cr * a + px[o] * (1 - a)
      px[o + 1] = cg * a + px[o + 1] * (1 - a)
      px[o + 2] = cb * a + px[o + 2] * (1 - a)
      px[o + 3] = 255 * a + px[o + 3] * (1 - a)
    }
  }
}

roundRect(8, 8, 240, 240, 56, [30, 32, 38])
roundRect(68, 40, 120, 48, 18, [110, 123, 242])
roundRect(68, 104, 120, 48, 24, [74, 79, 92])
roundRect(68, 168, 120, 48, 24, [74, 79, 92])
roundRect(30, 46, 14, 36, 7, [236, 238, 242])
roundRect(158, 52, 24, 24, 12, [61, 190, 118])

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, sum])
}
const head = Buffer.alloc(13)
head.writeUInt32BE(S, 0)
head.writeUInt32BE(S, 4)
head.set([8, 6, 0, 0, 0], 8)
const rows = Buffer.alloc(S * (S * 4 + 1))
for (let j = 0; j < S; j++) px.copy(rows, j * (S * 4 + 1) + 1, j * S * 4, (j + 1) * S * 4)
writeFileSync(
  new URL('../build/icon.png', import.meta.url),
  Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
)
