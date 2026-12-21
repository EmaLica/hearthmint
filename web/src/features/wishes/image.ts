import { api } from '../../lib/api.ts'
import type { Wish } from '../../lib/queries.ts'

const MAX_SIDE = 800

export function fitWithin(width: number, height: number, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export async function shrinkImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const { width, height } = fitWithin(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/jpeg', 0.82),
  )
}

export async function downloadImage(url: string): Promise<Blob> {
  const res = await fetch('/api/wishes/preview/image', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  if (!res.ok) throw new Error('no image')
  return shrinkImage(await res.blob())
}

export const uploadImage = (wishId: number, optionId: number, image: Blob) =>
  api<Wish>(`/api/wishes/${wishId}/options/${optionId}/image`, {
    method: 'PUT',
    body: image,
    headers: { 'content-type': image.type },
  })
