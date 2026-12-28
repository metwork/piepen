// Turns the icon of a website into the picture that Piepen stores.
import sharp from 'sharp'
import { filledTile, white } from './icon-fill.mjs'

// The app shows up to 54 px, which are 162 on many phones. Smaller icons keep their own size.
const largest = 192
// Classic app icons have 57 px. Smaller images look blurred.
const smallest = 57
// A tile with padding shows a logo at this part of its size.
const padded = 0.78
// The part of a round tile that a logo on a plain color may take.
const round = 0.96

function kind(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'png'
  if (b[0] === 0 && b[1] === 0 && b[2] === 1) return 'ico'
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (b.subarray(0, 4).toString() === 'RIFF') return 'webp'
  if (/<svg[\s>]/i.test(b.subarray(0, 4000).toString())) return 'svg'
}
// The largest PNG image inside an ICO file. Older bitmap entries are too small to matter.
function fromIco(b) {
  let best
  for (let i = 0; i < b.readUInt16LE(4); i++) {
    const length = b.readUInt32LE(6 + i * 16 + 8),
      offset = b.readUInt32LE(6 + i * 16 + 12)
    const entry = b.subarray(offset, offset + length)
    if (kind(entry) === 'png' && (!best || entry.length > best.length)) best = entry
  }
  return best
}
async function open(bytes) {
  const type = kind(bytes)
  const picture = type === 'ico' ? fromIco(bytes) : type && bytes
  if (type !== 'svg') return { image: picture && sharp(picture) }
  // A drawing has no size of its own. It is drawn large, because its margin may be cut away.
  const { width, height } = await sharp(bytes).metadata()
  const density = Math.min(9600, Math.max(72, (72 * 512) / Math.max(width, height)))
  return { image: sharp(bytes, { density }), drawn: true }
}
// The part of a picture that can be seen on a white tile.
function visible({ data, info: { width, height } }) {
  const box = { left: width, top: height, right: -1, bottom: -1, share: 0 }
  const darkest = [255, 255, 255],
    brightest = [0, 0, 0]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4
      if (data[p + 3] < 24 || white(data, p)) continue
      box.share += 1 / (width * height)
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y)
      if (data[p + 3] < 250) continue
      for (const c of [0, 1, 2]) {
        darkest[c] = Math.min(darkest[c], data[p + c])
        brightest[c] = Math.max(brightest[c], data[p + c])
      }
    }
  const area = ((box.right - box.left + 1) * (box.bottom - box.top + 1)) / (width * height)
  const plain = darkest.every((value, c) => brightest[c] - value < 24)
  return { ...box, empty: box.share < 0.03 || (plain && box.share > 0.94 * area) }
}
// Square icons, also with rounded corners, fill the tile. Points near the corners tell a rounded
// square from a circle. A logo on a white square is white at most of them and gets a margin instead.
function fills({ data, info: { width: size } }) {
  const [edge, near, middle] = [0.02, 0.12, 0.5].map((part) => Math.floor(part * size))
  const last = size - 1
  const points = [
    [middle, edge],
    [middle, last - edge],
    [edge, middle],
    [last - edge, middle],
    [near, near],
    [last - near, near],
    [near, last - near],
    [last - near, last - near],
  ].map(([x, y]) => (y * size + x) * 4)
  return points.every((p) => data[p + 3] > 200) && points.filter((p) => white(data, p)).length < 4
}
// The plain color around a logo and how far the logo reaches, with 1 for the edge of a round tile.
// A tile without a plain edge gives nothing.
function reach({ data, info: { width: size } }, look) {
  const last = size - 1
  let color = [255, 255, 255]
  const differs = (p, limit) => color.some((v, c) => Math.abs(data[p + c] - v) > limit)
  if (look === 'full') {
    const edge = []
    for (let i = 0; i < size; i++) edge.push(i, last * size + i, i * size, i * size + last)
    color = color.map((_, c) => edge.reduce((sum, p) => sum + data[p * 4 + c], 0) / edge.length)
    const other = edge.filter((p) => data[p * 4 + 3] < 250 || differs(p * 4, 8))
    if (other.length > 0.02 * edge.length) return {}
  }
  const distances = []
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 4
      if (data[p + 3] > 127 && differs(p, look === 'full' ? 40 : 10))
        distances.push(Math.hypot(x - last / 2, y - last / 2) / (size / 2))
    }
  // Single points at the very end do not count.
  const far = distances.sort((a, b) => a - b)[Math.floor(distances.length * 0.995)]
  return { color, far: far * (look === 'full' ? 1 : padded) }
}
// Returns { png, look } with "full" for icons that fill their tile and "padded" for those that get a
// white one, or { reason } for a picture that is of no use.
export async function iconImage(bytes) {
  const { image, drawn } = await open(bytes)
  if (!image) return { reason: 'unknown format' }
  const clear = { r: 0, g: 0, b: 0, alpha: 0 }
  const raw = await image
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = raw.info
  const side = Math.max(width, height)
  if (!drawn && Math.min(width, height) < smallest)
    return { reason: 'only ' + Math.min(width, height) + ' px' }
  const { left, top, right, bottom, empty } = visible(raw)
  if (empty) return { reason: 'nothing to see on white' }
  const picture = sharp(raw.data, { raw: raw.info })
  const square = (part, size) =>
    part
      .resize(size, size, { fit: 'contain', background: clear })
      .raw()
      .toBuffer({ resolveWithObject: true })
  const whole = await square(picture.clone(), Math.min(side, largest))
  const look = fills(whole) ? 'full' : 'padded'
  const wide = right - left + 1,
    high = bottom - top + 1
  // A logo becomes easier to recognize without the margin around it. Tiles may have a thin one too.
  const margin = Math.max(wide, high) < side * (look === 'full' ? 0.99 : 1)
  let best = margin
    ? await square(
        picture.extract({ left, top, width: wide, height: high }),
        Math.min(Math.max(wide, high), largest),
      )
    : whole
  let shown = look === 'full' && fills(best) ? 'full' : 'padded'
  const tile = shown === 'padded' && filledTile(best)
  if (tile) {
    best = { ...best, data: tile }
    shown = 'full'
  }
  const size = best.info.width
  let result = sharp(best.data, { raw: best.info })
  // The lists have round tiles. They would cut off a logo that reaches into the corners.
  const { far, color } = reach(best, shown)
  if (far > round) {
    const inner = Math.round((size * round) / far)
    const before = Math.floor((size - inner) / 2)
    const after = size - inner - before
    const [r, g, b] = color
    result = result.resize(inner, inner).extend({
      top: before,
      left: before,
      bottom: after,
      right: after,
      background: shown === 'full' ? { r, g, b, alpha: 1 } : clear,
    })
  }
  const png = await result.png({ compressionLevel: 9, palette: true }).toBuffer()
  return { png, look: shown, size, drawn }
}
