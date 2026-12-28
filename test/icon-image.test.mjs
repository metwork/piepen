import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { iconImage } from '../scripts/icon-image.mjs'

// An icon as a website sends it, with shapes on a square of 100 × 100 points.
const picture = (shapes, size = 256) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">${shapes}</svg>`,
    ),
  )
    .png()
    .toBuffer()
const box = (color, x = 0, y = 0, width = 100, height = 100) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${color}"/>`
const corners = [
  [2, 2],
  [88, 2],
  [2, 88],
  [88, 88],
]
const points = (png) =>
  sharp(png).flatten({ background: '#fff' }).raw().toBuffer({ resolveWithObject: true })
// Points outside a round tile that differ from the color around the logo.
async function cut({ png, look }, color) {
  const { data, info } = await points(png)
  const middle = (info.width - 1) / 2
  const radius = look === 'full' ? info.width / 2 : info.width / 2 / 0.78
  let count = 0
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++) {
      const p = (y * info.width + x) * info.channels
      if (Math.hypot(x - middle, y - middle) > radius)
        if (color.some((value, c) => Math.abs(value - data[p + c]) > 40)) count++
    }
  return count
}

test('Icons fill their tile or stand on a white one', async () => {
  const blue = await iconImage(await picture(box('#0044cc') + box('#fff', 30, 30, 40, 40)))
  assert.deepEqual([blue.look, blue.size], ['full', 192])
  const small = await iconImage(await picture(box('#0044cc') + box('#fff', 30, 30, 40, 40), 96))
  assert.deepEqual([small.look, small.size], ['full', 96])
  // The wide margin around a logo on white or on nothing is cut away.
  const logo = box('#cc0000', 30, 40, 20, 20) + box('#222222', 50, 40, 20, 20)
  for (const shapes of [box('#fff') + logo, logo]) {
    const icon = await iconImage(await picture(shapes, 200))
    assert.deepEqual([icon.look, icon.size], ['padded', 80])
  }
  // A round logo already fits and keeps its size.
  const disc = await iconImage(
    await picture('<circle cx="50" cy="50" r="50" fill="#cc0000"/>' + logo),
  )
  const { data, info } = await points(disc.png)
  const start = (Math.floor(info.height / 2) * info.width + 2) * info.channels
  assert.deepEqual([disc.look, ...data.subarray(start, start + 3)], ['padded', 204, 0, 0])
})
test('Pictures without a recognizable logo are left out', async () => {
  for (const [shapes, size, reason] of [
    [box('#0044cc') + box('#fff', 30, 30, 40, 40), 48, 'only 48 px'],
    [box('#fff', 30, 30, 40, 40), 256, 'nothing to see on white'],
    [box('#0044cc'), 256, 'nothing to see on white'],
  ])
    assert.deepEqual(await iconImage(await picture(shapes, size)), { reason })
  assert.deepEqual(await iconImage(Buffer.from('<html>')), { reason: 'unknown format' })
})
test('Round tiles do not cut off a logo that reaches into the corners', async () => {
  const letters = (color) => corners.map(([x, y]) => box(color, x, y, 10, 10)).join('')
  const blue = [0, 68, 204]
  const tile = await iconImage(await picture(box('#0044cc') + letters('#fff')))
  assert.deepEqual([tile.look, tile.size, await cut(tile, blue)], ['full', 192, 0])
  const logo = letters('#0044cc') + box('#cc0000', 40, 40, 20, 20)
  for (const shapes of [logo, box('#fff') + logo]) {
    const icon = await iconImage(await picture(shapes))
    assert.deepEqual([icon.look, icon.size, await cut(icon, [255, 255, 255])], ['padded', 192, 0])
  }
  // A pattern up to the edge belongs there.
  const pattern = await iconImage(await picture(box('#0044cc') + box('#ffcc00', 50)))
  const { data } = await points(pattern.png)
  assert.equal(pattern.look, 'full')
  assert.deepEqual([...data.subarray(0, 3), ...data.subarray(-3)], [...blue, 255, 204, 0])
})
