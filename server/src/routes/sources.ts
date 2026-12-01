import type { Source } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db'
import { numberSources } from '../lib/citations'
import { ExternalServiceError, fetchByDoi, looksLikeDoi, NotFoundError, searchCrossref } from '../lib/crossref'
import { findDuplicate } from '../lib/duplicates'
import { readingOrder } from '../lib/outline'
import { formatReference, normalizeDoi } from '../lib/reference'

const text = (max = 300) => z.string().trim().max(max)

/** Порожній рядок із форми означає «не задано». */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === '' ? null : value), schema.nullable())

const fields = {
  type: z.enum(['ARTICLE', 'BOOK', 'WEBSITE', 'OTHER']),
  title: z.string().trim().min(1, 'Вкажіть назву джерела').max(500, 'Назва задовга'),
  authors: z.array(z.string().trim().min(1).max(100)).max(50),
  year: optional(z.coerce.number().int().min(1000, 'Некоректний рік').max(2100, 'Некоректний рік')),
  container: text(),
  volume: text(50),
  issue: text(50),
  pages: text(50),
  city: text(100),
  publisher: text(),
  doi: optional(z.string().trim().transform(normalizeDoi)),
  // Лише http(s): адреса показується як посилання, тож схеми на кшталт javascript: неприпустимі.
  url: optional(z.string().trim().regex(/^https?:\/\/\S+$/i, 'Адреса має починатися з http:// або https://')),
  accessedAt: optional(z.coerce.date()),
  note: z.string().max(5000),
}

const createSchema = z.object({
  type: fields.type.default('OTHER'),
  title: fields.title,
  authors: fields.authors.default([]),
  year: fields.year.default(null),
  container: fields.container.default(''),
  volume: fields.volume.default(''),
  issue: fields.issue.default(''),
  pages: fields.pages.default(''),
  city: fields.city.default(''),
  publisher: fields.publisher.default(''),
  doi: fields.doi.default(null),
  url: fields.url.default(null),
  accessedAt: fields.accessedAt.default(null),
  note: fields.note.default(''),
  /** Додати попри схожість з наявним джерелом. */
  force: z.boolean().default(false),
})

// Без значень за замовчуванням: часткове оновлення не має чіпати полів, яких немає в запиті.
const updateSchema = z.object(fields).partial()

const CROSSREF_DOWN = 'Сервіс пошуку публікацій зараз недоступний. Спробуйте пізніше або додайте джерело вручну.'

function duplicateMessage(source: Pick<Source, 'title'>) {
  return `Схоже джерело вже є в бібліотеці: «${source.title}»`
}

/**
 * Бібліотека джерел однієї роботи. Підключається після перевірки, що робота
 * належить поточному користувачеві.
 */
export const sourcesRouter = Router({ mergeParams: true })

sourcesRouter.get('/', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const [project, sources, sections] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { sourceOrder: true } }),
    prisma.source.findMany({ where: { projectId } }),
    prisma.section.findMany({
      where: { projectId },
      select: {
        id: true,
        parentId: true,
        kind: true,
        title: true,
        position: true,
        weight: true,
        completed: true,
        citedSources: true,
      },
    }),
  ])
  const ordered = readingOrder(sections)
  res.json({
    order: project.sourceOrder,
    sources: numberSources(sources, sections, project.sourceOrder).map((source, index) => ({
      ...source,
      number: index + 1,
      reference: formatReference(source),
      // Розділи, в тексті яких є посилання на це джерело.
      citedIn: ordered
        .filter((section) => section.citedSources.includes(source.id))
        .map((section) => ({ id: section.id, kind: section.kind, number: section.number, title: section.title })),
    })),
  })
})

sourcesRouter.get('/search', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const query = z.string().trim().min(3, 'Введіть щонайменше три символи').max(300).parse(req.query.q)
  let found
  try {
    found = await searchCrossref(query)
  } catch (error) {
    if (!(error instanceof ExternalServiceError)) throw error
    res.status(502).json({ error: CROSSREF_DOWN })
    return
  }
  const existing = await prisma.source.findMany({ where: { projectId }, select: { id: true, title: true, doi: true, year: true } })
  res.json({
    // existingId підказує клієнтові, що публікація вже є в бібліотеці.
    results: found.map((source) => ({ ...source, existingId: findDuplicate(source, existing)?.id ?? null })),
  })
})

sourcesRouter.post('/doi', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { doi } = z.object({ doi: z.string().trim().min(1, 'Вкажіть DOI') }).parse(req.body)
  if (!looksLikeDoi(doi)) {
    res.status(400).json({ error: 'Це не схоже на DOI. Приклад: 10.1000/xyz123' })
    return
  }
  const existing = await prisma.source.findMany({ where: { projectId } })
  const sameDoi = existing.find((source) => source.doi === normalizeDoi(doi))
  if (sameDoi) {
    res.status(409).json({ error: duplicateMessage(sameDoi), duplicateId: sameDoi.id })
    return
  }

  let found
  try {
    found = await fetchByDoi(doi)
  } catch (error) {
    if (error instanceof NotFoundError) {
      res.status(404).json({ error: 'Публікацію з таким DOI не знайдено' })
      return
    }
    if (!(error instanceof ExternalServiceError)) throw error
    res.status(502).json({ error: CROSSREF_DOWN })
    return
  }
  const duplicate = findDuplicate(found, existing)
  if (duplicate) {
    res.status(409).json({ error: duplicateMessage(duplicate), duplicateId: duplicate.id })
    return
  }
  const source = await prisma.source.create({ data: { ...found, projectId } })
  res.status(201).json({ source })
})

sourcesRouter.post('/', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { force, ...data } = createSchema.parse(req.body)
  const existing = await prisma.source.findMany({ where: { projectId } })
  const duplicate = findDuplicate(data, existing)
  // Два записи з одним DOI — це завжди одне й те саме видання, тому тут force не діє.
  const sameDoi = duplicate && data.doi && duplicate.doi === data.doi
  if (duplicate && (!force || sameDoi)) {
    res.status(409).json({ error: duplicateMessage(duplicate), duplicateId: duplicate.id })
    return
  }
  const source = await prisma.source.create({ data: { ...data, projectId } })
  res.status(201).json({ source })
})

sourcesRouter.patch('/:sourceId', async (req, res) => {
  const { id: projectId, sourceId } = req.params as { id: string; sourceId: string }
  const data = updateSchema.parse(req.body)
  const current = await prisma.source.findFirst({ where: { id: sourceId, projectId } })
  if (!current) {
    res.status(404).json({ error: 'Джерело не знайдено' })
    return
  }
  if (data.doi && data.doi !== current.doi) {
    const taken = await prisma.source.findFirst({ where: { projectId, doi: data.doi, id: { not: sourceId } } })
    if (taken) {
      res.status(409).json({ error: duplicateMessage(taken), duplicateId: taken.id })
      return
    }
  }
  const source = await prisma.source.update({ where: { id: sourceId }, data })
  res.json({ source })
})

sourcesRouter.delete('/:sourceId', async (req, res) => {
  const { id: projectId, sourceId } = req.params as { id: string; sourceId: string }
  const { count } = await prisma.source.deleteMany({ where: { id: sourceId, projectId } })
  if (count === 0) {
    res.status(404).json({ error: 'Джерело не знайдено' })
    return
  }
  res.status(204).end()
})
