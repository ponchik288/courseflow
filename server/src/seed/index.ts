import { readFile } from 'node:fs/promises'
import path from 'node:path'
import jwt from 'jsonwebtoken'
import { prisma } from '../db'
import { addDays, isoDay, localDay, utcDay } from '../lib/days'
import { schedule } from '../lib/plan'
import { markdownToDoc } from './markdown'

/*
 * Наповнює застосунок роботою з текстових файлів: npm run seed [-- <тека>].
 * За замовчуванням береться демонстраційна робота з теки seed/demo.
 *
 * Скрипт працює як звичайний клієнт: створює роботу, тексти, джерела, план і слайди
 * запитами до API запущеного сервера, тому всі дані проходять ті самі перевірки, що й
 * введені вручну. Напряму в базу записується лише те, чого через API зробити не можна:
 * дати в минулому для історії готовності, репетицій і кроків плану.
 */

interface SeedConfig {
  user: { name: string; email: string; password?: string }
  project: Record<string, unknown> & { topic: string; deadlineInDays?: number }
  sources?: (Record<string, unknown> & { key: string })[]
  /** Файл із текстом для кожної частини: ключ — номер розділу («1.1») або вид частини («INTRO»). */
  sections?: Record<string, string>
  /** Які частини позначити завершеними: перелік ключів або «all». */
  completed?: string[] | 'all'
  /**
   * Календарний план. true — план складається наприкінці: у нього входять лише незавершені
   * частини, а терміни йдуть від сьогодні. 'fromStart' — план складено в перший день роботи
   * (history.startedDaysAgo): у ньому всі частини, терміни розподілено від того дня до дня здачі.
   */
  plan?: boolean | 'fromStart'
  /** Позначити виконаними завершальні кроки плану, не привʼязані до розділів: перевірку, презентацію, репетицію. */
  planDone?: boolean
  tasks?: { title: string; dueInDays?: number; done?: boolean }[]
  slides?: 'template' | { title: string; content?: string; speech?: string }[]
  questions?: 'template' | { text: string; answer?: string; prepared?: boolean }[]
  /** Тривалість репетицій у секундах, від найдавнішої до найновішої. */
  rehearsals?: number[]
  /** Готовність у попередні дні: робота «починається» startedDaysAgo днів тому. */
  history?: { startedDaysAgo: number; progress: number[] }
}

interface OutlineNode {
  id: string
  kind: string
  number: string | null
  children: OutlineNode[]
}

const directory = path.resolve(process.argv[2] ?? 'seed/demo')
const API = process.env.SEED_API ?? `http://localhost:${process.env.PORT ?? 3001}/api`
const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }

let cookie = ''

async function call<T = unknown>(
  method: string,
  url: string,
  body?: unknown,
  file?: { type: string; data: Buffer },
): Promise<T> {
  const headers: Record<string, string> = {}
  if (cookie) headers.Cookie = cookie
  if (file) headers['Content-Type'] = file.type
  else if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${API}${url}`, {
    method,
    headers,
    body: file ? new Uint8Array(file.data) : body === undefined ? undefined : JSON.stringify(body),
  }).catch((error: unknown) => {
    throw new Error(`Сервер за адресою ${API} не відповідає. Запустіть його командою npm run dev.`, { cause: error })
  })
  const issued = response.headers.getSetCookie()
  if (issued.length > 0) cookie = issued.map((item) => item.split(';')[0]).join('; ')
  if (response.status === 204) return undefined as T
  const data = (await response.json().catch(() => null)) as { error?: string } | null
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${data?.error ?? ''}`)
  return data as T
}

/**
 * Вхід від імені власника роботи. Наявному користувачеві сесія видається напряму,
 * підписана ключем сервера: скрипт запускає адміністратор, і пароль йому не потрібен.
 * Нового користувача (демонстраційного) скрипт реєструє через API.
 */
async function signIn(user: SeedConfig['user']) {
  const existing = await prisma.user.findUnique({ where: { email: user.email }, select: { id: true } })
  if (existing) {
    const secret = process.env.JWT_SECRET
    if (!secret) throw new Error('JWT_SECRET не задано: скрипт запускається з теки server, де лежить файл .env')
    cookie = `cf_session=${jwt.sign({ sub: existing.id }, secret, { expiresIn: '1h' })}`
    return
  }
  if (!user.password) throw new Error(`Користувача ${user.email} немає: зареєструйтеся в застосунку або вкажіть пароль у project.json`)
  await call('POST', '/auth/register', user)
}

const flatten = (nodes: OutlineNode[]): OutlineNode[] => nodes.flatMap((node) => [node, ...flatten(node.children)])

async function main() {
  const config = JSON.parse(await readFile(path.join(directory, 'project.json'), 'utf8')) as SeedConfig
  const today = localDay()
  const inDays = (count: number) => isoDay(addDays(today, count))

  await signIn(config.user)

  // Повторний запуск замінює роботу з тією самою темою, а не створює копію.
  const { projects } = await call<{ projects: { id: string; topic: string }[] }>('GET', '/projects')
  for (const project of projects.filter((item) => item.topic === config.project.topic)) {
    await call('DELETE', `/projects/${project.id}`)
  }

  const { topic, type, university, faculty, supervisor, deadlineInDays, ...details } = config.project
  const deadline = deadlineInDays === undefined ? (details.deadline ?? null) : inDays(deadlineInDays)
  delete details.deadline
  const created = await call<{ project: { id: string } }>('POST', '/projects', { topic, type, university, faculty, supervisor, deadline })
  const base = `/projects/${created.project.id}`
  if (Object.keys(details).length > 0) await call('PATCH', base, details)

  const sourceIds = new Map<string, string>()
  for (const { key, ...fields } of config.sources ?? []) {
    const { source } = await call<{ source: { id: string } }>('POST', `${base}/sources`, { ...fields, force: true })
    sourceIds.set(key, source.id)
  }

  // Зображення завантажуються тоді, коли текст уперше на них посилається.
  const imageUrls = new Map<string, string>()
  const pendingImages = new Set<string>()
  const uploadImages = async () => {
    for (const file of pendingImages) {
      const type = IMAGE_TYPES[path.extname(file).toLowerCase()]
      if (!type) throw new Error(`Рисунок ${file}: підтримуються лише PNG і JPEG`)
      const { image } = await call<{ image: { url: string } }>('POST', `${base}/images`, undefined, {
        type,
        data: await readFile(path.join(directory, file)),
      })
      imageUrls.set(file, image.url)
    }
    pendingImages.clear()
  }

  const outline = flatten((await call<{ project: { outline: OutlineNode[] } }>('GET', base)).project.outline)
  const sectionId = (key: string) => {
    const node = outline.find((item) => item.number === key) ?? outline.find((item) => item.kind === key)
    if (!node) throw new Error(`У структурі роботи немає частини «${key}»`)
    return node.id
  }

  for (const [key, file] of Object.entries(config.sections ?? {})) {
    const markdown = await readFile(path.join(directory, file), 'utf8')
    const context = {
      source: (sourceKey: string) => {
        const id = sourceIds.get(sourceKey)
        if (!id) throw new Error(`${file}: у project.json немає джерела з ключем «${sourceKey}»`)
        return id
      },
      // Перший прохід лише збирає назви файлів; адреси підставляються після завантаження.
      image: (name: string) => {
        const url = imageUrls.get(name)
        if (!url) pendingImages.add(name)
        return url ?? name
      },
    }
    markdownToDoc(markdown, context)
    await uploadImages()
    await call('PATCH', `${base}/sections/${sectionId(key)}`, { content: markdownToDoc(markdown, context) })
  }

  // План «із першого дня» складається до позначок «завершено», щоб у нього ввійшли всі частини роботи.
  if (config.plan === 'fromStart') await call('POST', `${base}/tasks/plan`)

  const completed = config.completed === 'all' ? Object.keys(config.sections ?? {}) : (config.completed ?? [])
  for (const key of completed) await call('PATCH', `${base}/sections/${sectionId(key)}`, { completed: true })

  if (config.plan === true) await call('POST', `${base}/tasks/plan`)
  if (config.planDone) {
    const { tasks } = await call<{ tasks: { id: string; planned: boolean; done: boolean; section: object | null }[] }>(
      'GET',
      `${base}/tasks`,
    )
    // Кроки, привʼязані до розділів, виконані тоді, коли завершено розділ; решту позначаємо тут.
    for (const task of tasks.filter((item) => item.planned && !item.section && !item.done)) {
      await call('PATCH', `${base}/tasks/${task.id}`, { done: true })
    }
  }
  for (const task of config.tasks ?? []) {
    const dueDate = task.dueInDays === undefined ? '' : inDays(task.dueInDays)
    const { task: saved } = await call<{ task: { id: string } }>('POST', `${base}/tasks`, { title: task.title, dueDate })
    if (task.done) await call('PATCH', `${base}/tasks/${saved.id}`, { done: true })
  }

  if (config.slides === 'template') await call('POST', `${base}/defense/slides/template`, {})
  else {
    for (const { title, ...rest } of config.slides ?? []) {
      const { slide } = await call<{ slide: { id: string } }>('POST', `${base}/defense/slides`, { title })
      if (Object.keys(rest).length > 0) await call('PATCH', `${base}/defense/slides/${slide.id}`, rest)
    }
  }
  if (config.questions === 'template') await call('POST', `${base}/defense/questions/template`)
  else {
    for (const { text, ...rest } of config.questions ?? []) {
      const { question } = await call<{ question: { id: string } }>('POST', `${base}/defense/questions`, { text })
      if (Object.keys(rest).length > 0) await call('PATCH', `${base}/defense/questions/${question.id}`, rest)
    }
  }
  for (const seconds of config.rehearsals ?? []) await call('POST', `${base}/defense/rehearsals`, { seconds })

  await backdate(created.project.id, config, today)

  const { project } = await call<{ project: { progress: number } }>('GET', base)
  console.log(`Готово: «${topic}», готовність ${project.progress} %.`)
  console.log(`Обліковий запис: ${config.user.email}`)
}

/** Переносить початок роботи, історію готовності, терміни плану та репетиції в минуле. */
async function backdate(projectId: string, config: SeedConfig, today: Date) {
  const { history, rehearsals = [] } = config
  if (history && config.plan === 'fromStart') {
    // Терміни кроків перераховуються так, ніби план склали в перший день роботи.
    const start = addDays(today, -history.startedDaysAgo)
    const { deadline } = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { deadline: true } })
    const steps = await prisma.task.findMany({
      where: { projectId, planned: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { section: { select: { weight: true } } },
    })
    if (deadline) {
      const dates = schedule(
        steps.map((step) => step.section?.weight ?? step.weight),
        start,
        utcDay(deadline),
      )
      for (const [index, step] of steps.entries()) {
        await prisma.task.update({ where: { id: step.id }, data: { dueDate: dates[index] } })
      }
    }
  }
  if (history) {
    const start = addDays(today, -history.startedDaysAgo)
    const sections = await prisma.section.findMany({ where: { projectId }, select: { charCount: true } })
    const chars = sections.reduce((sum, section) => sum + section.charCount, 0)
    const final = Math.max(1, history.progress.at(-1) ?? 1)
    // Північ за місцевим часом переводиться в мітку часу, яку localDay поверне як той самий день.
    await prisma.project.update({
      where: { id: projectId },
      data: { createdAt: new Date(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 12) },
    })
    for (const [offset, progress] of history.progress.entries()) {
      const day = addDays(start, offset)
      // Сьогоднішній запис уже зробив сервер: він відповідає справжньому стану роботи.
      if (day.getTime() >= today.getTime()) break
      const entry = { progress, chars: Math.round((chars * progress) / final) }
      await prisma.progressEntry.upsert({
        where: { projectId_day: { projectId, day } },
        create: { projectId, day, ...entry },
        update: entry,
      })
    }
  }
  if (rehearsals.length > 0) {
    const saved = await prisma.rehearsal.findMany({ where: { projectId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    // Репетиції розкладаються по одній на день, остання — сьогодні.
    for (const [index, rehearsal] of saved.entries()) {
      const daysAgo = saved.length - 1 - index
      await prisma.rehearsal.update({
        where: { id: rehearsal.id },
        data: { createdAt: new Date(Date.now() - daysAgo * 86_400_000) },
      })
    }
  }
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
