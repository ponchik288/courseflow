import type { Task } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db'
import { diffDays, isoDay, localDay, utcDay } from '../lib/days'
import { buildOutline, sectionLabel, type FlatSection, type OutlineNode } from '../lib/outline'
import { buildPlan, schedule, type PlanLeaf } from '../lib/plan'
import { progressSelect, recordProgress } from '../lib/progressLog'

const titleField = z.string().trim().min(1, 'Вкажіть назву завдання').max(200, 'Назва задовга')

/** Дата з форми: «2026-12-14», порожній рядок або null. Зберігається як північ за UTC. */
const dueField = z
  .preprocess((value) => (value === '' ? null : value), z.iso.date('Некоректна дата').nullable())
  .transform((value) => (value ? new Date(`${value}T00:00:00.000Z`) : null))

const createSchema = z.object({ title: titleField, dueDate: dueField.default(null) })
const updateSchema = z.object({ title: titleField, dueDate: dueField, done: z.boolean() }).partial()
const reorderSchema = z.object({ ids: z.array(z.string()).min(1).max(500) })

type Node = OutlineNode<FlatSection>

/** Усі розділи роботи за ідентифікатором, уже з номерами. */
async function sectionNodes(projectId: string): Promise<{ outline: Node[]; byId: Map<string, Node> }> {
  const sections = await prisma.section.findMany({ where: { projectId }, select: progressSelect })
  const outline = buildOutline<FlatSection>(sections)
  const byId = new Map<string, Node>()
  const visit = (nodes: Node[]) => {
    for (const node of nodes) {
      byId.set(node.id, node)
      visit(node.children)
    }
  }
  visit(outline)
  return { outline, byId }
}

/** Крок, привʼязаний до розділу, виконаний тоді, коли завершено сам розділ. */
function isDone(task: Task, sections: Map<string, Node>): boolean {
  const node = task.sectionId ? sections.get(task.sectionId) : undefined
  return node ? node.completed : task.done
}

function serialize(task: Task, sections: Map<string, Node>) {
  const node = task.sectionId ? sections.get(task.sectionId) : undefined
  return {
    id: task.id,
    title: task.title,
    dueDate: task.dueDate ? isoDay(task.dueDate) : null,
    done: isDone(task, sections),
    planned: task.planned,
    section: node ? { id: node.id, kind: node.kind, number: node.number, title: node.title } : null,
  }
}

/** Термін роботи, придатний для планування, або текст помилки. */
async function planDeadline(projectId: string, today: Date): Promise<{ deadline: Date } | { error: string }> {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { deadline: true } })
  if (!project.deadline) return { error: 'Спершу вкажіть термін здачі роботи' }
  const deadline = utcDay(project.deadline)
  if (diffDays(today, deadline) < 0) return { error: 'Термін здачі вже минув: оновіть його в параметрах роботи' }
  return { deadline }
}

/**
 * Перераховує терміни невиконаних кроків плану: дні від сьогодні до терміну здачі
 * діляться між ними в нинішньому порядку пропорційно до ваг. Виконані кроки дат не змінюють.
 */
async function redatePlan(projectId: string, today: Date, deadline: Date): Promise<void> {
  const [tasks, { byId }] = await Promise.all([
    prisma.task.findMany({ where: { projectId, planned: true }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] }),
    sectionNodes(projectId),
  ])
  const open = tasks.filter((task) => !isDone(task, byId))
  // Вага привʼязаного кроку — це вага його розділу: якщо студент змінив ваги, план це врахує.
  const weights = open.map((task) => (task.sectionId ? (byId.get(task.sectionId)?.weight ?? 0) : task.weight))
  const dates = schedule(weights, today, deadline)
  await prisma.$transaction(
    open.map((task, index) => prisma.task.update({ where: { id: task.id }, data: { dueDate: dates[index] } })),
  )
}

/**
 * Завдання однієї роботи: кроки календарного плану та власні завдання студента.
 * Підключається після перевірки, що робота належить поточному користувачеві.
 */
export const tasksRouter = Router({ mergeParams: true })

tasksRouter.get('/', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const [tasks, { byId }] = await Promise.all([
    prisma.task.findMany({ where: { projectId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] }),
    sectionNodes(projectId),
  ])
  res.json({ tasks: tasks.map((task) => serialize(task, byId)) })
})

tasksRouter.post('/', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const data = createSchema.parse(req.body)
  const last = await prisma.task.findFirst({
    where: { projectId, planned: false },
    orderBy: { position: 'desc' },
    select: { position: true },
  })
  const task = await prisma.task.create({
    data: { projectId, title: data.title, dueDate: data.dueDate, position: (last?.position ?? -1) + 1 },
    select: { id: true },
  })
  res.status(201).json({ task })
})

/**
 * Складає календарний план заново: незавершені частини роботи в рекомендованому порядку
 * плюс завершальні кроки, з термінами від сьогодні до дня здачі. Власні завдання не змінюються.
 */
tasksRouter.post('/plan', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const today = localDay()
  const range = await planDeadline(projectId, today)
  if ('error' in range) {
    res.status(400).json({ error: range.error })
    return
  }
  const { outline } = await sectionNodes(projectId)
  const leaves: PlanLeaf[] = []
  const collect = (nodes: Node[], group: string) => {
    for (const node of nodes) {
      if (node.children.length > 0) collect(node.children, group)
      else {
        leaves.push({
          id: node.id,
          kind: node.kind,
          group,
          label: sectionLabel(node),
          weight: node.weight,
          completed: node.completed,
        })
      }
    }
  }
  for (const node of outline) collect([node], node.kind)

  const steps = buildPlan(leaves)
  const dates = schedule(
    steps.map((step) => step.weight),
    today,
    range.deadline,
  )
  await prisma.$transaction([
    prisma.task.deleteMany({ where: { projectId, planned: true } }),
    prisma.task.createMany({
      data: steps.map((step, position) => ({
        projectId,
        planned: true,
        title: step.title,
        sectionId: step.sectionId,
        weight: step.weight,
        dueDate: dates[position],
        position,
      })),
    }),
  ])
  res.status(201).json({ count: steps.length })
})

/** Перераховує терміни невиконаних кроків плану від сьогодні, не змінюючи їхнього порядку. */
tasksRouter.post('/replan', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const today = localDay()
  const range = await planDeadline(projectId, today)
  if ('error' in range) {
    res.status(400).json({ error: range.error })
    return
  }
  await redatePlan(projectId, today, range.deadline)
  res.status(204).end()
})

/**
 * Змінює порядок кроків плану. Запит містить усі кроки в новому порядку;
 * після перестановки терміни невиконаних кроків перераховуються, щоб план лишався послідовним.
 */
tasksRouter.post('/reorder', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { ids } = reorderSchema.parse(req.body)
  const planned = await prisma.task.findMany({ where: { projectId, planned: true }, select: { id: true } })
  const known = new Set(planned.map((task) => task.id))
  if (ids.length !== known.size || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id))) {
    res.status(400).json({ error: 'Порядок має містити всі кроки плану по одному разу' })
    return
  }
  await prisma.$transaction(ids.map((id, position) => prisma.task.update({ where: { id }, data: { position } })))
  const today = localDay()
  const range = await planDeadline(projectId, today)
  // Без чинного терміну лишається сам порядок: розподіляти дні немає між чим.
  if ('deadline' in range) await redatePlan(projectId, today, range.deadline)
  res.status(204).end()
})

tasksRouter.patch('/:taskId', async (req, res) => {
  const { id: projectId, taskId } = req.params as { id: string; taskId: string }
  const data = updateSchema.parse(req.body)
  const task = await prisma.task.findFirst({ where: { id: taskId, projectId } })
  if (!task) {
    res.status(404).json({ error: 'Завдання не знайдено' })
    return
  }
  if (data.dueDate !== undefined && task.planned) {
    res.status(400).json({
      error: 'Терміни кроків плану розраховуються автоматично: змініть порядок кроків або переплануйте роботу',
    })
    return
  }
  await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id: task.id }, data })
    // Позначка кроку, привʼязаного до розділу, — це позначка самого розділу.
    if (data.done !== undefined && task.sectionId) {
      await tx.section.update({ where: { id: task.sectionId }, data: { completed: data.done } })
    }
  })
  if (data.done !== undefined && task.sectionId) await recordProgress(projectId)
  res.status(204).end()
})

tasksRouter.delete('/:taskId', async (req, res) => {
  const { id: projectId, taskId } = req.params as { id: string; taskId: string }
  const { count } = await prisma.task.deleteMany({ where: { id: taskId, projectId } })
  if (count === 0) {
    res.status(404).json({ error: 'Завдання не знайдено' })
    return
  }
  res.status(204).end()
})
