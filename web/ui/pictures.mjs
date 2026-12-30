// Pictures of the user: a field to choose one, and the icon that is made of it.
import { t } from '../../shared/language.mjs'
import { btn, saveButton } from './dom.mjs'

export const pictureField =
  '<div class="ownPicture"><div></div><input type="file" accept="image/*" hidden><p role="alert"></p></div>'
// A chosen picture shows at once and is saved along with the rest of the form. The badge is drawn
// for a picture, or for none.
export function wirePicture(form, image, badge) {
  const saving = saveButton(form)
  const [view, input, alert] = form.querySelector('.ownPicture').children
  const show = () => {
    view.innerHTML =
      badge(image) +
      btn('choosePicture', image ? t('Change picture') : t('Choose your own picture')) +
      (image ? btn('removePicture', t('Remove picture'), 'link danger') : '')
  }
  const change = (next) => {
    image = next
    saving.hidden = false
    show()
  }
  view.onclick = ({ target }) => {
    const act = target.closest('button')?.dataset.act
    if (act === 'choosePicture') input.click()
    if (act === 'removePicture') change('')
  }
  input.onchange = async () => {
    const [file] = input.files
    if (!file) return
    alert.textContent = ''
    saving.disabled = true
    try {
      change(await iconFrom(file))
    } catch {
      alert.textContent = t('This picture cannot be opened. Use a JPG or PNG file.')
    } finally {
      // Otherwise the same file could not be chosen again.
      input.value = ''
      saving.disabled = false
    }
  }
  show()
  return {
    show,
    get image() {
      return image
    },
  }
}

// The icons have the size of those in web/shops/.
const size = 96
// Around a logo without a background, like the padding of the other icons.
const margin = 10

function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.imageSmoothingQuality = 'high'
  return { canvas, pen }
}
function resized(source, width, height) {
  const { canvas, pen } = surface(width, height)
  pen.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

// What the picture says about its background: the color of its corners if all are alike, and
// whether it is an app icon that fills its square except for the rounded corners.
function background({ canvas, pen }) {
  const { width, height } = canvas
  const { data } = pen.getImageData(0, 0, width, height)
  // The position is given in parts of the width and the height.
  const at = ([x, y]) => {
    const start = 4 * (Math.floor(y * height) * width + Math.floor(x * width))
    return [...data.subarray(start, start + 4)]
  }
  const near = 0.02,
    far = 0.98
  const corners = [
    [near, near],
    [far, near],
    [near, far],
    [far, far],
  ].map(at)
  const isClear = ([, , , alpha]) => alpha < 128
  if (corners.some(isClear)) {
    const filled = [
      [0.5, near],
      [0.5, far],
      [near, 0.5],
      [far, 0.5],
      [0.13, 0.13],
      [0.87, 0.13],
      [0.13, 0.87],
      [0.87, 0.87],
    ].every((place) => !isClear(at(place)))
    // Other icons are made for a light background. One in white needs a dark one.
    let light = 0,
      seen = 0
    for (let i = 0; i < data.length; i += 4) {
      light += data[i + 3] * (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
      seen += data[i + 3]
    }
    return { color: light > 225 * seen ? '#172e30' : '#fff', padded: !filled }
  }
  const [first] = corners
  const plain = corners.every((color) => color.every((part, i) => Math.abs(part - first[i]) < 24))
  return { color: plain && 'rgb(' + first.slice(0, 3) + ')' }
}

// Firefox squeezes a drawing that only has a view box, so that becomes its size.
async function withSize(file) {
  if (file.type !== 'image/svg+xml') return file
  const drawing = new DOMParser().parseFromString(await file.text(), file.type)
  const root = drawing.documentElement
  const box = root.viewBox?.baseVal
  if (!box?.width) return file
  root.setAttribute('width', box.width)
  root.setAttribute('height', box.height)
  return new Blob([new XMLSerializer().serializeToString(drawing)], { type: file.type })
}
const asAddress = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

// Turns a picture of any size into an icon. It is drawn anew, so nothing else of the file is kept,
// such as the place where a photo was taken.
async function iconFrom(file) {
  const image = new Image()
  image.src = await asAddress(await withSize(file))
  await image.decode()
  const { naturalWidth, naturalHeight } = image
  if (!naturalWidth || !naturalHeight) throw Error('Picture without a size')
  const longest = Math.max(naturalWidth, naturalHeight)
  // Drawings without pixels get enough of them, and huge photos fit into the memory of a phone.
  const scale = Math.min(2048, Math.max(4 * size, longest)) / longest
  let source = resized(image, naturalWidth * scale, naturalHeight * scale)

  const small = 128 / Math.max(source.width, source.height)
  const sample = surface(source.width * small, source.height * small)
  sample.pen.drawImage(source, 0, 0, sample.canvas.width, sample.canvas.height)
  const { color, padded } = background(sample)
  // A logo stays complete, a photo fills the square.
  const inner = padded ? size - 2 * margin : size
  const side = color ? Math.max(source.width, source.height) : Math.min(source.width, source.height)
  const width = (inner * source.width) / side
  const height = (inner * source.height) / side
  // Halving step by step keeps thin lines that one large step would skip.
  while (source.width > 2 * width) source = resized(source, source.width / 2, source.height / 2)

  const { canvas, pen } = surface(size, size)
  pen.fillStyle = color || '#fff'
  pen.fillRect(0, 0, size, size)
  pen.drawImage(source, (size - width) / 2, (size - height) / 2, width, height)
  const exact = canvas.toDataURL('image/png')
  // The edges of a logo stay sharp as PNG. For a photo that would take several times the space.
  return exact.length < 12000 ? exact : canvas.toDataURL('image/jpeg', 0.9)
}
