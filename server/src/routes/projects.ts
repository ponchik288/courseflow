import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../auth'
import { prisma } from '../db'
import { buildOutline, calcProgress } from '../lib/outline'
import { COURSEWORK_TEMPLATE } from '../lib/template'

const projectSchema = z.object({
  topic: z.string().trim().min(5, 'Тема має містити щонайменше 5 символів'),
  type: z.enum(['COURSEWORK', 'BACHELOR', 'MASTER']).default('COURSEWORK'),
  university: z.string().trim().default(''),
  faculty: z.string().trim().default(''),
  supervisor: z.string().trim().default(''),
  deadline: z.coerce.date().nullish(),
})

const sectionSelect = {
  id: true,
  parentId: true,
  kind: true,
  title: true,
  position: true,
  weight: true,
  completed: true,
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

projectsRouter.post('/', async (req, res) => {
  const data = projectSchema.parse(req.body)
  const project = await prisma.project.create({
    data: {
      ...data,
      userId: res.locals.userId,
      sections: {
        create: COURSEWORK_TEMPLATE.map((node, position) => ({
          kind: node.kind,
          title: node.title,
          weight: node.weight,
          position,
        })),
      },
    },
    include: { sections: { select: { id: true, position: true } } },
  })

  // Підрозділи створюються другим кроком, бо їм потрібен id батьківського розділу.
  const children = COURSEWORK_TEMPLATE.flatMap((node, position) => {
    const parentId = project.sections.find((s) => s.position === position)!.id
    return (node.children ?? []).map((child, childPosition) => ({
      projectId: project.id,
      parentId,
      kind: child.kind,
      title: child.title,
      weight: child.weight,
      position: childPosition,
    }))
  })
  await prisma.section.createMany({ data: children })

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
  const data = projectSchema.partial().extend({ archived: z.boolean().optional() }).parse(req.body)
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

projectsRouter.patch('/:id/sections/:sectionId', async (req, res) => {
  const data = z
    .object({ title: z.string().trim().min(1).optional(), completed: z.boolean().optional() })
    .parse(req.body)
  const section = await prisma.section.findFirst({
    where: {
      id: req.params.sectionId,
      project: { id: req.params.id, userId: res.locals.userId },
    },
  })
  if (!section) {
    res.status(404).json({ error: 'Розділ не знайдено' })
    return
  }
  await prisma.section.update({ where: { id: section.id }, data })
  res.status(204).end()
})
