// Lets discs and squares of color fill their tile, like the icons of apps do.

// The points of an outline, two for each degree
const steps = 720
const median = (values) => values.sort((a, b) => a - b)[values.length >> 1]
// The tiles of the app are white.
export const white = (data, p) => Math.min(data[p], data[p + 1], data[p + 2]) > 245

function onWhite(clear) {
  const data = Buffer.from(clear)
  for (let p = 0; p < data.length; p += 4) {
    const cover = data[p + 3] / 255
    for (const c of [0, 1, 2]) data[p + c] = Math.round(data[p + c] * cover + 255 * (1 - cover))
    data[p + 3] = 255
  }
  return data
}
// How far a point is from the middle. All points at the same distance form a circle with a power of
// 2, and a square with rounded corners with a power of 4.
const distance = (power, x, y) => (Math.abs(x) ** power + Math.abs(y) ** power) ** (1 / power)
// The positions of these points, all around. A part of 1 reaches the edge of the picture.
function outline(size, power, part) {
  const middle = (size - 1) / 2
  return Array.from({ length: steps }, (_, i) => {
    const x = Math.cos((i / steps) * 2 * Math.PI),
      y = Math.sin((i / steps) * 2 * Math.PI)
    const scale = (part * middle) / distance(power, x, y)
    return (Math.round(middle + y * scale) * size + Math.round(middle + x * scale)) * 4
  })
}
// The colors at the edge of the shape continue up to the corners. Returns the new picture, or nothing
// for other shapes, frames and rings with a gap, which look better on a white tile.
export function filledTile({ data: clear, info: { width: size } }) {
  const data = onWhite(clear),
    middle = (size - 1) / 2
  const colored = (p) => !white(data, p)
  const share = (points, test = colored) => points.filter(test).length / steps
  const light = (points) =>
    points.reduce((sum, p) => sum + Math.min(data[p], data[p + 1], data[p + 2]), 0) / steps
  for (const power of [4, 2]) {
    const ring = (part) => outline(size, power, part)
    const outer = share(ring(0.98))
    if (Math.max(outer, share(ring(0.95))) < 0.88) {
      // Something reaches into the corners, so this is no circle either.
      if (outer > 0.55) return
      continue
    }
    // The outermost points in full color. The edge itself is often blurred.
    const part = [0.98, 0.96, 0.94, 0.92, 0.9].find(
      (part) => light(ring(part)) - light(ring(part - 0.02)) < 12,
    )
    if (!part) return
    const edge = ring(part)
    if (share(edge) < 0.99) return
    // A few degrees to both sides decide together, so that single points leave no stripes.
    const near = (i) => Array.from({ length: 17 }, (_, k) => edge[(i + k - 8 + steps) % steps])
    const colors = edge.map((_, i) => [0, 1, 2].map((c) => median(near(i).map((p) => data[p + c]))))
    if (power === 4) {
      const main = [0, 1, 2].map((c) => median(colors.map((color) => color[c])))
      const plain = share(edge, (p) => main.every((v, c) => Math.abs(v - data[p + c]) < 30))
      // Letters in the corners end there.
      if (plain > 0.95) colors.fill(main)
      // A frame around a white middle
      if (share(ring(0.8)) < 0.6) return
    }
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (distance(power, x - middle, y - middle) <= part * middle) continue
        const turn = Math.atan2(y - middle, x - middle) / (2 * Math.PI)
        data.set(colors[Math.round((turn + 1) * steps) % steps], (y * size + x) * 4)
      }
    return data
  }
}
