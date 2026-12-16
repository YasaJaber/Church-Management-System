// Sharp on a full-screen phone or laptop, and about a tenth of a camera photo's size.
const MAX_SIDE = 1600
const QUALITY = 0.85

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, QUALITY))

async function decode(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Shrinks a photo in the browser before it is uploaded. The browser applies the
 * camera's rotation while decoding, so the result is always upright.
 * Returns the original when it cannot be decoded or is already smaller.
 */
export async function compressImage(file: File): Promise<File> {
  // A canvas keeps only the first frame of an animation.
  if (file.type === 'image/gif') return file

  try {
    const image = await decode(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))

    const context = canvas.getContext('2d')
    if (!context) return file
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    let blob = await toBlob(canvas, 'image/webp')
    // Safari cannot write WebP and silently returns a PNG instead.
    if (blob?.type !== 'image/webp') {
      context.globalCompositeOperation = 'destination-over'
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      blob = await toBlob(canvas, 'image/jpeg')
    }

    // The server refuses other formats (such as an iPhone's HEIC), so those are always converted.
    const accepted = /^image\/(jpe?g|png|webp)$/.test(file.type)
    if (!blob || (accepted && blob.size >= file.size)) return file

    const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.' + extension, { type: blob.type })
  } catch {
    return file
  }
}
