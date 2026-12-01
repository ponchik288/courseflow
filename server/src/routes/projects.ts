import type { Prisma } from '@prisma/client'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { requireAuth } from '../auth'
import { prisma } from '../db'
import { buildAdvice } from '../lib/advice'
import { localDay, utcDay } from '../lib/days'
import { buildOutline, calcProgress, readingOrder, sectionLabel } from '../lib/outline'
import { buildPace } from '../lib/pace'
import { progressSelect, recordProgress } from '../lib/progressLog'
import { COURSEWORK_TEMPLATE, type TemplateNode } from '../lib/template'
import { defenseRouter } from './defense'
import { exportRouter } from './export'
import { imagesRouter } from './images'
import { sectionsRouter } from './sections'
import { sourcesRouter } from './sources'
import { tasksRouter } from './tasks'

const topicField = z.string().trim().min(5, 'Тема має містити щонайменше 5 символів')
const typeField = z.enum(['COURSEWORK', 'BACHELOR', 'MASTER'])
const textField = z.string().trim()
const deadlineField = z.coerce.date().nullable()
const targetPagesField = z.coerce
  .number('Обсяг має бути числом')
  .int('Обсяг має бути цілим числом сторінок')
  .min(5, 'Обсяг має бути не менший за 5 сторінок')
  .max(300, 'Обсяг має бути не більший за 300 сторінок')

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
    targetPages: targetPagesField,
    defenseMinutes: z.coerce
      .number('Тривалість має бути числом')
      .int('Тривалість має бути цілим числом хвилин')
      .min(1, 'Доповідь триває щонайменше хвилину')
      .max(60, 'Доповідь не може тривати довше за годину'),
    // Дані титульної сторінки
    ministry: textField.max(200),
    department: textField.max(200),
    specialty: textField.max(200),
    student: textField.max(200),
    studentGroup: textField.max(50),
    studentFemale: z.boolean(),
    supervisorTitle: textField.max(200),
    city: textField.max(100),
    year: z.preprocess(
      (value) => (value === '' ? null : value),
      z.coerce.number().int().min(2000, 'Некоректний рік').max(2100, 'Некоректний рік').nullable(),
    ),
  })
  .partial()

export const projectsRouter = Router()
projectsRouter.use(requireAuth)

projectsRouter.get('/', async (_req, res) => {
  const projects = await prisma.project.findMany({
    where: { userId: res.locals.userId },
    orderBy: { updatedAt: 'desc' },
    include: { sections: { select: progressSelect }, _count: { select: { sources: true } } },
  })
  res.json({
    projects: projects.map(({ sections, _count, ...project }) => ({
      ...project,
      progress: calcProgress(sections, project.targetPages),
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
  // Перша точка графіка темпу: нульова готовність у день створення.
  await recordProgress(project.id)
  res.status(201).json({ project: { id: project.id } })
})

// Пошук завжди обмежений власником, тому чужий проєкт виглядає як неіснуючий.
async function findOwned(projectId: string, userId: string) {
  return prisma.project.findFirst({ where: { id: projectId, userId } })
}

projectsRouter.get('/:id', async (req, res) => {
  const project = await prisma.project.findFirst({
    where: { id: req.params.id, userId: res.locals.userId },
    include: { sections: { select: progressSelect }, _count: { select: { sources: true } } },
  })
  if (!project) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }
  const { sections, _count, ...rest } = project
  res.json({
    project: {
      ...rest,
      progress: calcProgress(sections, project.targetPages),
      sourcesCount: _count.sources,
      outline: buildOutline(sections, project.targetPages),
    },
  })
})

/**
 * Темп роботи й поради «що робити далі». Обидві частини рахуються з одного знімка стану:
 * готовності, журналу готовності по днях, завдань і бібліотеки джерел.
 */
projectsRouter.get('/:id/insights', async (req, res) => {
  const project = await prisma.project.findFirst({
    where: { id: req.params.id, userId: res.locals.userId },
    include: {
      sections: { select: { ...progressSelect, citedSources: true } },
      sources: { select: { id: true } },
      tasks: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
      progressLog: { orderBy: { day: 'asc' } },
    },
  })
  if (!project) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }

  const today = localDay()
  const deadline = project.deadline ? utcDay(project.deadline) : null
  const progress = calcProgress(project.sections, project.targetPages)
  const nodes = readingOrder(project.sections, project.targetPages)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  /** Вид розділу верхнього рівня, до якого належить вузол. */
  const groupOf = (node: (typeof nodes)[number]): string => {
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    return parent ? groupOf(parent) : node.kind
  }

  const pace = buildPace({
    start: localDay(project.createdAt),
    deadline,
    today,
    progress,
    log: project.progressLog,
    totalChars: project.sections.reduce((sum, section) => sum + section.charCount, 0),
    targetPages: project.targetPages,
  })

  const cited = new Set(project.sections.flatMap((section) => section.citedSources))
  const advice = buildAdvice({
    today,
    deadline,
    progress,
    leaves: nodes
      .filter((node) => node.children.length === 0)
      .map((node) => ({
        id: node.id,
        kind: node.kind,
        group: groupOf(node),
        label: sectionLabel(node),
        completed: node.completed,
        charCount: node.charCount,
        targetChars: node.targetChars,
      })),
    sources: {
      total: project.sources.length,
      uncited: project.sources.filter((source) => !cited.has(source.id)).length,
    },
    tasks: project.tasks.map((task) => {
      const section = task.sectionId ? byId.get(task.sectionId) : undefined
      return {
        title: task.title,
        dueDate: task.dueDate,
        done: section ? section.completed : task.done,
        planned: task.planned,
        sectionId: task.sectionId,
        sectionKind: section?.kind ?? null,
      }
    }),
    lagDays: pace.lagDays,
    pagesPerDay: pace.pagesPerDay,
  })

  res.json({ pace, advice })
})

projectsRouter.patch('/:id', async (req, res) => {
  const data = updateSchema.parse(req.body)
  if (!(await findOwned(req.params.id, res.locals.userId))) {
    res.status(404).json({ error: 'Роботу не знайдено' })
    return
  }
  const project = await prisma.project.update({ where: { id: req.params.id }, data })
  // Від цільового обсягу залежить готовність кожного розділу, тож журнал темпу оновлюється.
  if (data.targetPages !== undefined) await recordProgress(project.id)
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
projectsRouter.use('/:id/tasks', requireOwnedProject, tasksRouter)
projectsRouter.use('/:id/defense', requireOwnedProject, defenseRouter)
// Перевірка готовності (/review) та експорт (/export) живуть в одному модулі.
projectsRouter.use('/:id', requireOwnedProject, exportRouter)
