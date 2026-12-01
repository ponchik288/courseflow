import express, { Router } from 'express'
import { prisma } from '../db'

const MAX_BYTES = 5 * 1024 * 1024

/** Сигнатури файлів: тип визначається за першими байтами, а не за заголовком запиту. */
const SIGNATURES = [
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
]

function detectMime(data: Buffer): string | null {
  const match = SIGNATURES.find(({ bytes }) => bytes.every((byte, index) => data[index] === byte))
  return match?.mime ?? null
}

/**
 * Зображення для рисунків однієї роботи. Підключається після перевірки, що робота
 * належить поточному користувачеві.
 */
export const imagesRouter = Router({ mergeParams: true })

imagesRouter.post('/', express.raw({ type: ['image/png', 'image/jpeg'], limit: MAX_BYTES }), async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const body: unknown = req.body
  const mime = Buffer.isBuffer(body) ? detectMime(body) : null
  if (!Buffer.isBuffer(body) || !mime) {
    res.status(415).json({ error: 'Підтримуються лише зображення PNG та JPEG' })
    return
  }
  const image = await prisma.image.create({
    // Копія у власний ArrayBuffer: саме такий тип Prisma очікує для поля Bytes.
    data: { projectId, mime, data: new Uint8Array(body) },
    select: { id: true },
  })
  res.status(201).json({ image: { id: image.id, url: `/api/projects/${projectId}/images/${image.id}` } })
})

imagesRouter.get('/:imageId', async (req, res) => {
  const { id: projectId, imageId } = req.params as { id: string; imageId: string }
  const image = await prisma.image.findFirst({ where: { id: imageId, projectId } })
  if (!image) {
    res.status(404).json({ error: 'Зображення не знайдено' })
    return
  }
  res
    .set({
      'Content-Type': image.mime,
      // Вміст зображення за його ідентифікатором не змінюється, тому браузер може кешувати його надовго.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    })
    .end(Buffer.from(image.data))
})
