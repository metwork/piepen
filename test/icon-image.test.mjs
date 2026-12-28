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
// The colors at places given in percent of the width and height.
const names = { red: [204, 0, 0], blue: [0, 68, 204], white: [255, 255, 255] }
async function colors({ png }, ...places) {
  const { data, info } = await points(png)
  const at = (part) => Math.min(info.width - 1, Math.floor((part * info.width) / 100))
  return places.map(([x, y]) => {
    const p = (at(y) * info.width + at(x)) * info.channels
    return Object.keys(names).find((name) =>
      names[name].every((value, c) => Math.abs(value - data[p + c]) < 25),
    )
  })
}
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
  // The thin seam around a tile goes as well.
  const seam = await iconImage(await picture(box('#0044cc', 1, 1, 98, 98) + logo))
  assert.deepEqual([seam.look, ...(await colors(seam, [1, 1]))], ['full', 'blue'])
})
test('Discs and squares of color fill their tile up to the corners', async () => {
  const circle = (fill, r = 50) => `<circle cx="50" cy="50" r="${r}" fill="${fill}"/>`
  const letters = box('#fff', 30, 40, 40, 20)
  // With a margin, without one, on white or on nothing
  for (const shapes of [
    circle('#cc0000') + letters,
    circle('#cc0000', 40) + letters,
    box('#fff') + circle('#cc0000', 40) + letters,
    '<rect x="15" y="15" width="70" height="70" rx="14" fill="#cc0000"/>' + letters,
  ]) {
    const icon = await iconImage(await picture(shapes, 300))
    assert.deepEqual(
      [icon.look, ...(await colors(icon, [1, 1], [99, 50], [50, 50]))],
      ['full', 'red', 'red', 'white'],
    )
  }
  // Neither a blurred edge nor a thin line shows in the corners.
  const line = '<path d="M50 50 90 10" stroke="#fff"/>'
  const disc = await picture(circle('#cc0000', 45) + letters)
  const blurred = await sharp(disc).blur(4).toBuffer()
  for (const bytes of [blurred, await picture(circle('#cc0000', 45) + line)]) {
    const icon = await iconImage(bytes)
    assert.deepEqual([icon.look, ...(await colors(icon, [98, 2]))], ['full', 'red'])
  }
  // A sign near the corner of a square stays visible in a round tile.
  const square = box('#0044cc', 10, 10, 80, 80) + box('#ffcc00', 15, 15, 12, 12)
  const corner = await iconImage(await picture(square))
  assert.deepEqual([corner.look, await cut(corner, names.blue)], ['full', 0])
  // Every direction continues its own color, a ring keeps its white middle.
  const halves = circle('#cc0000') + '<path d="M50 0a50 50 0 0 1 0 100z" fill="#0044cc"/>'
  const ring = await iconImage(await picture(halves + circle('#fff', 38) + letters))
  assert.deepEqual(
    [ring.look, ...(await colors(ring, [2, 2], [98, 98], [50, 20]))],
    ['full', 'red', 'blue', 'white'],
  )
  // Frames, rings with a gap and other shapes keep their form on a white tile.
  const sign = box('#cc0000', 45, 20, 10, 60)
  for (const shapes of [
    box('#0044cc', 10, 10, 80, 80) + box('#fff', 18, 18, 64, 64) + sign,
    circle('#0044cc') + circle('#fff', 30) + box('#fff', 50, 46, 50, 8),
    '<path d="M50 5 95 50 50 95 5 50z" fill="#0044cc"/>' + letters,
    '<path d="M29 0h42l29 29v42l-29 29H29L0 71V29z" fill="#0044cc"/>' + letters,
    box('#0044cc', 0, 0, 48, 48) + box('#cc0000', 52, 0, 48, 48) + box('#222', 0, 52, 100, 48),
    circle('#0044cc', 35) + box('#cc0000', 12, 12, 76, 14) + box('#cc0000', 12, 74, 76, 14),
  ]) {
    const icon = await iconImage(await picture(shapes))
    assert.deepEqual([icon.look, ...(await colors(icon, [1, 1]))], ['padded', 'white'])
  }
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
