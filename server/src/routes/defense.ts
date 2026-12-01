import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db'
import { countWords, slideTemplate, speechSeconds, TYPICAL_QUESTIONS, WORDS_PER_MINUTE } from '../lib/defense'

const slideFields = {
  title: z.string().trim().min(1, 'Вкажіть назву слайда').max(200, 'Назва задовга'),
  content: z.string().max(5000, 'Текст слайда задовгий'),
  speech: z.string().max(10_000, 'Текст доповіді до слайда задовгий'),
}
const questionFields = {
  text: z.string().trim().min(3, 'Запитання закоротке').max(500, 'Запитання задовге'),
  answer: z.string().max(5000, 'Відповідь задовга'),
  prepared: z.boolean(),
}
const reorderSchema = z.object({ ids: z.array(z.string()).min(1).max(100) })
const rehearsalSchema = z.object({ seconds: z.number().int().min(1).max(3 * 60 * 60) })

const byPosition = [{ position: 'asc' as const }, { id: 'asc' as const }]

/**
 * Підготовка до захисту: план слайдів із текстом доповіді, запитання комісії та репетиції.
 * Підключається після перевірки, що робота належить поточному користувачеві.
 */
export const defenseRouter = Router({ mergeParams: true })

defenseRouter.get('/', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const [project, slides, questions, rehearsals] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { defenseMinutes: true } }),
    prisma.slide.findMany({ where: { projectId }, orderBy: byPosition }),
    prisma.question.findMany({ where: { projectId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.rehearsal.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ])
  res.json({
    minutes: project.defenseMinutes,
    wordsPerMinute: WORDS_PER_MINUTE,
    slides: slides.map(({ id, title, content, speech }) => ({
      id,
      title,
      content,
      speech,
      // Тривалість кожного слайда рахується з тексту доповіді до нього.
      words: countWords(speech),
      seconds: speechSeconds(speech),
    })),
    questions: questions.map(({ id, text, answer, prepared }) => ({ id, text, answer, prepared })),
    rehearsals: rehearsals.map(({ id, seconds, limitSeconds, createdAt }) => ({ id, seconds, limitSeconds, createdAt })),
  })
})

/** Створює план із 12 слайдів. Наявний план замінюється лише за явної згоди (replace). */
defenseRouter.post('/slides/template', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { replace } = z.object({ replace: z.boolean().default(false) }).parse(req.body ?? {})
  const existing = await prisma.slide.count({ where: { projectId } })
  if (existing > 0 && !replace) {
    res.status(409).json({ error: 'План слайдів уже є. Щоб створити його заново, підтвердьте заміну.' })
    return
  }
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } })
  const drafts = slideTemplate(project)
  await prisma.$transaction([
    prisma.slide.deleteMany({ where: { projectId } }),
    prisma.slide.createMany({ data: drafts.map((draft, position) => ({ projectId, position, ...draft })) }),
  ])
  res.status(201).json({ count: drafts.length })
})

defenseRouter.post('/slides', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { title } = z.object({ title: slideFields.title }).parse(req.body)
  const last = await prisma.slide.findFirst({ where: { projectId }, orderBy: { position: 'desc' }, select: { position: true } })
  const slide = await prisma.slide.create({
    data: { projectId, title, position: (last?.position ?? -1) + 1 },
    select: { id: true },
  })
  res.status(201).json({ slide })
})

/** Новий порядок слайдів: запит містить усі слайди по одному разу. */
defenseRouter.post('/slides/reorder', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { ids } = reorderSchema.parse(req.body)
  const slides = await prisma.slide.findMany({ where: { projectId }, select: { id: true } })
  const known = new Set(slides.map((slide) => slide.id))
  if (ids.length !== known.size || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id))) {
    res.status(400).json({ error: 'Порядок має містити всі слайди по одному разу' })
    return
  }
  await prisma.$transaction(ids.map((id, position) => prisma.slide.update({ where: { id }, data: { position } })))
  res.status(204).end()
})

defenseRouter.patch('/slides/:slideId', async (req, res) => {
  const { id: projectId, slideId } = req.params as { id: string; slideId: string }
  const data = z.object(slideFields).partial().parse(req.body)
  const { count } = await prisma.slide.updateMany({ where: { id: slideId, projectId }, data })
  if (count === 0) {
    res.status(404).json({ error: 'Слайд не знайдено' })
    return
  }
  res.status(204).end()
})

defenseRouter.delete('/slides/:slideId', async (req, res) => {
  const { id: projectId, slideId } = req.params as { id: string; slideId: string }
  const { count } = await prisma.slide.deleteMany({ where: { id: slideId, projectId } })
  if (count === 0) {
    res.status(404).json({ error: 'Слайд не знайдено' })
    return
  }
  res.status(204).end()
})

/** Додає типові запитання комісії, яких у списку ще немає. */
defenseRouter.post('/questions/template', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const existing = await prisma.question.findMany({ where: { projectId }, select: { text: true } })
  const known = new Set(existing.map((question) => question.text))
  const fresh = TYPICAL_QUESTIONS.filter((text) => !known.has(text))
  // Час створення визначає порядок у списку, тому кожне запитання отримує свою мітку.
  const now = Date.now()
  await prisma.question.createMany({
    data: fresh.map((text, index) => ({ projectId, text, createdAt: new Date(now + index) })),
  })
  res.status(201).json({ count: fresh.length })
})

defenseRouter.post('/questions', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { text } = z.object({ text: questionFields.text }).parse(req.body)
  const question = await prisma.question.create({ data: { projectId, text }, select: { id: true } })
  res.status(201).json({ question })
})

defenseRouter.patch('/questions/:questionId', async (req, res) => {
  const { id: projectId, questionId } = req.params as { id: string; questionId: string }
  const data = z.object(questionFields).partial().parse(req.body)
  const { count } = await prisma.question.updateMany({ where: { id: questionId, projectId }, data })
  if (count === 0) {
    res.status(404).json({ error: 'Запитання не знайдено' })
    return
  }
  res.status(204).end()
})

defenseRouter.delete('/questions/:questionId', async (req, res) => {
  const { id: projectId, questionId } = req.params as { id: string; questionId: string }
  const { count } = await prisma.question.deleteMany({ where: { id: questionId, projectId } })
  if (count === 0) {
    res.status(404).json({ error: 'Запитання не знайдено' })
    return
  }
  res.status(204).end()
})

/** Зберігає результат репетиції разом із лімітом часу, який діяв на той момент. */
defenseRouter.post('/rehearsals', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { seconds } = rehearsalSchema.parse(req.body)
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { defenseMinutes: true } })
  const rehearsal = await prisma.rehearsal.create({
    data: { projectId, seconds, limitSeconds: project.defenseMinutes * 60 },
    select: { id: true },
  })
  res.status(201).json({ rehearsal })
})
