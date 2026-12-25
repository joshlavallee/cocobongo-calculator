import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import { PAGE_BREAK } from './readSlip.ts'

/** Reads the text in pictures on this device. The pictures never leave it. */

const TARGET_WIDTH = 1500
const MAX_HEIGHT = 9000

/** Text reads best as large, dark letters on a light background. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const picture = await createImageBitmap(file)
  const scale = Math.min(3, Math.max(1, TARGET_WIDTH / picture.width), MAX_HEIGHT / picture.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * scale)
  canvas.height = Math.round(picture.height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error("This browser can't open pictures.")
  context.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const { data } = image
  let total = 0
  for (let index = 0; index < data.length; index += 4) {
    const grey = 0.3 * data[index]! + 0.59 * data[index + 1]! + 0.11 * data[index + 2]!
    data[index] = grey
    total += grey
  }
  const isDark = total / (data.length / 4) < 128
  for (let index = 0; index < data.length; index += 4) {
    const grey = isDark ? 255 - data[index]! : data[index]!
    data[index] = data[index + 1] = data[index + 2] = grey
  }
  context.putImageData(image, 0, 0)
  return canvas
}

export async function readPictures(files: File[], onProgress: (share: number) => void): Promise<string> {
  const absolute = (path: string) => new URL(path, document.baseURI).href
  const { createWorker } = await import('tesseract.js')
  let done = 0
  const worker = await createWorker('eng', 1, {
    workerPath: absolute(workerUrl), corePath: absolute(coreUrl), langPath: absolute(`${import.meta.env.BASE_URL}ocr`),
    logger: ({ status, progress }) => { if (status === 'recognizing text') onProgress((done + progress) / files.length) },
  })
  try {
    const pages: string[] = []
    for (const file of files) {
      const { data } = await worker.recognize(await prepare(file))
      pages.push(data.text)
      done += 1
    }
    return pages.join(PAGE_BREAK)
  } finally {
    await worker.terminate()
  }
}
