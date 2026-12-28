// Whether an icon exists and is a square PNG of a useful size.
import { existsSync, readFileSync } from 'node:fs'

export function isIcon(name) {
  const file = new URL('../web/' + name + '.png', import.meta.url)
  if (!existsSync(file)) return false
  const bytes = readFileSync(file)
  const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  return bytes.toString('latin1', 1, 4) === 'PNG' && width === height && width >= 57 && width <= 192
}
