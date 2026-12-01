import type { Prisma, SectionKind } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db'
import { captionNumbering } from '../lib/captions'
import { citationContext } from '../lib/citations'
import { analyzeContent, isDocument } from '../lib/content'
import { buildOutline, findNode, sectionDepth } from '../lib/outline'
import { recordProgress } from '../lib/progressLog'

/** Частини, якими керує користувач: їх можна додавати, перейменовувати, переміщувати й видаляти. */
const STRUCTURE_KINDS: SectionKind[] = ['CHAPTER', 'SUBSECTION', 'APPENDIX']
/** Частини без власного тексту: титульна сторінка заповнюється з даних роботи, зміст і список джерел формуються автоматично. */
const NO_TEXT_KINDS: SectionKind[] = ['TITLE_PAGE', 'CONTENTS', 'SOURCES']
/** Частини, що за вимогами стоять перед розділами. Новий розділ без попередників стає одразу після них. */
const FRONT_KINDS: SectionKind[] = ['TITLE_PAGE', 'ABSTRACT', 'ABSTRACT_EN', 'GLOSSARY', 'CONTENTS', 'INTRO']
/** Вимоги допускають нумерацію до третього рівня: 1, 1.1, 1.1.1. */
const MAX_DEPTH = 3
const DEFAULT_WEIGHT: Record<string, number> = { CHAPTER: 10, SUBSECTION: 5, APPENDIX: 4 }

const titleField = z.string().trim().min(1, 'Вкажіть назву').max(200, 'Назва задовга')

const createSchema = z.object({
  kind: z.enum(['CHAPTER', 'SUBSECTION', 'APPENDIX']),
  parentId: z.string().nullable().default(null),
  title: titleField,
})

const updateSchema = z
  .object({
    title: titleField,
    completed: z.boolean(),
    content: z.unknown(),
    // Вага у формулі готовності: частка розділу в роботі відносно суми ваг усіх частин.
    weight: z
      .number('Вага має бути числом')
      .int('Вага має бути цілим числом')
      .min(0, 'Вага не може бути відʼємною')
      .max(100, 'Вага не може перевищувати 100'),
  })
  .partial()

const reorderSchema = z.object({ ids: z.array(z.string()).min(1).max(200) })

const outlineSelect = {
  id: true,
  parentId: true,
  kind: true,
  title: true,
  position: true,
  weight: true,
  completed: true,
  figureCount: true,
  tableCount: true,
  listingCount: true,
  citedSources: true,
} as const

/**
 * Маршрути розділів однієї роботи. Підключаються після перевірки, що робота
 * належить поточному користувачеві, тому тут достатньо звіряти projectId.
 */
export const sectionsRouter = Router({ mergeParams: true })

sectionsRouter.get('/:sectionId', async (req, res) => {
  const { id: projectId, sectionId } = req.params as { id: string; sectionId: string }
  const section = await prisma.section.findFirst({
    where: { id: sectionId, projectId },
    select: { id: true, kind: true, title: true, hint: true, content: true, completed: true, updatedAt: true },
  })
  if (!section) {
    res.status(404).json({ error: 'Розділ не знайдено' })
    return
  }
  const [sections, sources, project] = await Promise.all([
    prisma.section.findMany({ where: { projectId }, select: outlineSelect }),
    prisma.source.findMany({ where: { projectId }, select: { id: true, title: true, authors: true, createdAt: true } }),
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { sourceOrder: true } }),
  ])
  const node = findNode(buildOutline(sections), sectionId)
  res.json({
    section: { ...section, number: node?.number ?? null },
    numbering: captionNumbering(sections, sectionId),
    citations: citationContext(sections, sources, sectionId, project.sourceOrder),
  })
})

sectionsRouter.post('/', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const data = createSchema.parse(req.body)
  const sections = await prisma.section.findMany({
    where: { projectId },
    select: { id: true, parentId: true, kind: true, position: true },
    orderBy: { position: 'asc' },
  })
  const siblings = sections.filter((section) => section.parentId === data.parentId)
  const lastPosition = siblings.at(-1)?.position ?? -1

  if (data.kind === 'SUBSECTION') {
    const parent = sections.find((section) => section.id === data.parentId)
    if (!parent || !STRUCTURE_KINDS.includes(parent.kind)) {
      res.status(400).json({ error: 'Підрозділ можна додати лише до розділу, підрозділу або додатка' })
      return
    }
    if (sectionDepth(sections, parent.id) >= MAX_DEPTH) {
      res.status(400).json({ error: 'Вимоги допускають не більше трьох рівнів: 1, 1.1, 1.1.1' })
      return
    }
  } else if (data.parentId !== null) {
    res.status(400).json({ error: 'Розділи й додатки стоять лише на верхньому рівні' })
    return
  }

  // Новий розділ стає після останнього розділу (або після вступу), а не в кінець роботи:
  // висновки, список джерел і додатки за вимогами йдуть після основної частини.
  let position = lastPosition + 1
  if (data.kind === 'CHAPTER') {
    const anchor =
      siblings.findLast((section) => section.kind === 'CHAPTER') ??
      siblings.findLast((section) => FRONT_KINDS.includes(section.kind))
    position = anchor ? anchor.position + 1 : 0
  }

  const section = await prisma.$transaction(async (tx) => {
    await tx.section.updateMany({
      where: { projectId, parentId: data.parentId, position: { gte: position } },
      data: { position: { increment: 1 } },
    })
    return tx.section.create({
      data: {
        projectId,
        parentId: data.parentId,
        kind: data.kind,
        title: data.title,
        position,
        weight: DEFAULT_WEIGHT[data.kind],
      },
      select: { id: true },
    })
  })
  await recordProgress(projectId)
  res.status(201).json({ section })
})

/**
 * Змінює порядок сусідніх розділів. Наявні позиції цих розділів розподіляються
 * між ними в новому порядку, тому частини з фіксованим місцем не зсуваються.
 */
sectionsRouter.post('/reorder', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { ids } = reorderSchema.parse(req.body)
  const sections = await prisma.section.findMany({
    where: { projectId, id: { in: ids } },
    select: { id: true, parentId: true, kind: true, position: true },
  })
  const sameGroup =
    sections.length === ids.length &&
    new Set(ids).size === ids.length &&
    sections.every((section) => section.parentId === sections[0].parentId && section.kind === sections[0].kind)
  if (!sameGroup || !STRUCTURE_KINDS.includes(sections[0].kind)) {
    res.status(400).json({ error: 'Переміщувати можна лише сусідні розділи одного виду' })
    return
  }
  const positions = sections.map((section) => section.position).sort((a, b) => a - b)
  await prisma.$transaction(
    ids.map((id, index) => prisma.section.update({ where: { id }, data: { position: positions[index] } })),
  )
  res.status(204).end()
})

sectionsRouter.patch('/:sectionId', async (req, res) => {
  const { id: projectId, sectionId } = req.params as { id: string; sectionId: string }
  const data = updateSchema.parse(req.body)
  const section = await prisma.section.findFirst({ where: { id: sectionId, projectId }, select: { id: true, kind: true } })
  if (!section) {
    res.status(404).json({ error: 'Розділ не знайдено' })
    return
  }

  const update: Prisma.SectionUpdateInput = {}
  if (data.completed !== undefined) update.completed = data.completed
  if (data.weight !== undefined) update.weight = data.weight
  if (data.title !== undefined) {
    if (!STRUCTURE_KINDS.includes(section.kind)) {
      res.status(400).json({ error: 'Назву цієї частини визначають вимоги до курсової, змінити її не можна' })
      return
    }
    update.title = data.title
  }
  if (data.content !== undefined) {
    if (NO_TEXT_KINDS.includes(section.kind) || !isDocument(data.content)) {
      res.status(400).json({ error: 'Ця частина не має власного тексту або вміст пошкоджено' })
      return
    }
    update.content = data.content as Prisma.InputJsonValue
    Object.assign(update, analyzeContent(data.content))
  }

  const saved = await prisma.section.update({
    where: { id: section.id },
    data: update,
    select: { id: true, title: true, completed: true, charCount: true, wordCount: true, updatedAt: true },
  })
  // Назва на готовність не впливає; усе інше змінює її, тож журнал темпу оновлюється.
  if (data.completed !== undefined || data.weight !== undefined || data.content !== undefined) {
    await recordProgress(projectId)
  }
  res.json({ section: saved })
})

sectionsRouter.delete('/:sectionId', async (req, res) => {
  const { id: projectId, sectionId } = req.params as { id: string; sectionId: string }
  const section = await prisma.section.findFirst({ where: { id: sectionId, projectId }, select: { id: true, kind: true } })
  if (!section) {
    res.status(404).json({ error: 'Розділ не знайдено' })
    return
  }
  if (!STRUCTURE_KINDS.includes(section.kind)) {
    res.status(400).json({ error: 'Це обовʼязкова частина курсової, видалити її не можна' })
    return
  }
  // Підрозділи та привʼязані до них кроки плану видаляються каскадно разом із розділом.
  await prisma.section.delete({ where: { id: section.id } })
  await recordProgress(projectId)
  res.status(204).end()
})
