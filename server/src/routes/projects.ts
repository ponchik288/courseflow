import type { Prisma } from '@prisma/client'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { requireAuth } from '../auth'
import { prisma } from '../db'
import { buildOutline, calcProgress } from '../lib/outline'
import { COURSEWORK_TEMPLATE, type TemplateNode } from '../lib/template'
import { imagesRouter } from './images'
import { sectionsRouter } from './sections'
import { sourcesRouter } from './sources'

const topicField = z.string().trim().min(5, 'Тема має містити щонайменше 5 символів')
const typeField = z.enum(['COURSEWORK', 'BACHELOR', 'MASTER'])
const textField = z.string().trim()
const deadlineField = z.coerce.date().nullable()

const createSchema = z.object({
  topic: topicField,
  type: typeField.default('COURSEWORK'),
  university: textField.default(''),
  faculty: textField.default(''),
  supervisor: textField.default(''),
  deadline: deadlineField.optional(),
})

// Окрема схема без значень за замовчуванням: у Zod 4 вони спрацьовують і для необовʼязкових
// полів, тож часткове оновлення (наприклад, лише archived) скидало б решту полів до типових.
const updateSchema = z
  .object({
    topic: topicField,
    type: typeField,
    university: textField,
    faculty: textField,
    supervisor: textField,
    deadline: deadlineField,
    archived: z.boolean(),
    sourceOrder: z.enum(['CITATION', 'ALPHABET']),
  })
  .partial()

const sectionSelect = {
  id: true,
  parentId: true,
  kind: true,
  title: true,
  position: true,
  weight: true,
  completed: true,
  charCount: true,
} as const

export const projectsRouter = Router()
projectsRouter.use(requireAuth)

projectsRouter.get('/', async (_req, res) => {
  const projects = await prisma.project.findMany({
    where: { userId: res.locals.userId },
    orderBy: { updatedAt: 'desc' },
    include: { sections: { select: sectionSelect }, _count: { select: { sources: true } } },
  })
  res.json({
    projects: projects.map(({ sections, _count, ...project }) => ({
      ...project,
      progress: calcProgress(sections),
      sourcesCount: _count.sources,
    })),
  })
})

/** Рекурсивно створює розділи шаблону: кожен рівень отримує id батька з попереднього. */
async function createSections(
  tx: Prisma.TransactionClient,
  projectId: string,
  nodes: TemplateNode[],
  parentId: string | null,
) {
  for (const [position, node] of nodes.entries()) {
    const section = await tx.section.create({
      data: {
        projectId,
        parentId,
        kind: node.kind,
        title: node.title,
        weight: node.weight,
        hint: node.hint ?? '',
        position,
      },
    })
    if (node.children?.length) await createSections(tx, projectId, node.children, section.id)
  }
}

projectsRouter.post('/', async (req, res) => {
  const data = createSchema.parse(req.body)
  // Робота й уся її структура створюються однією транзакцією: або все, або нічого.
  const project = await prisma.$transaction(async (tx) => {
    const created = await tx.project.create({ data: { ...data, userId: res.locals.userId } })
    await createSections(tx, created.id, COURSEWORK_TEMPLATE, null)
    return created
  })
  res.status(201).json({ project: { id: project.id } })
})

// Пошук завжди обмежений власником, тому чужий проєкт виглядає як неіснуючий.
async function findOwned(projectId: string, userId: string) {
  return prisma.project.findFirst({ where: { id: projectId, userId } })
}

projectsRouter.get('/:id', async (req, res) => {
  const project = await prisma.project.findFirst({
    where: { id: req.params.id, userId: res.locals.userId },
    include: { sections: { select: sectionSelect }, _count: { select: { sources: true } } },
  })
  if (!project) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }
  const { sections, _count, ...rest } = project
  res.json({
    project: {
      ...rest,
      progress: calcProgress(sections),
      sourcesCount: _count.sources,
      outline: buildOutline(sections),
    },
  })
})

projectsRouter.patch('/:id', async (req, res) => {
  const data = updateSchema.parse(req.body)
  if (!(await findOwned(req.params.id, res.locals.userId))) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }
  const project = await prisma.project.update({ where: { id: req.params.id }, data })
  res.json({ project })
})

projectsRouter.delete('/:id', async (req, res) => {
  if (!(await findOwned(req.params.id, res.locals.userId))) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }
  await prisma.project.delete({ where: { id: req.params.id } })
  res.status(204).end()
})

/** Пропускає далі лише запити до роботи поточного користувача; чужа робота виглядає як неіснуюча. */
async function requireOwnedProject(req: Request, res: Response, next: NextFunction) {
  if (!(await findOwned(String(req.params.id), res.locals.userId))) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }
  next()
}

projectsRouter.use('/:id/sections', requireOwnedProject, sectionsRouter)
projectsRouter.use('/:id/images', requireOwnedProject, imagesRouter)
projectsRouter.use('/:id/sources', requireOwnedProject, sourcesRouter)
