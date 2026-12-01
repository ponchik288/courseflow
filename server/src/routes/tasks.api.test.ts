import { describe, expect, it } from 'vitest'
import { addDays, isoDay, localDay } from '../lib/days'
import { createProject, doc, flatten, getOutline, paragraph, signUp } from '../test/helpers'

interface TaskView {
  id: string
  title: string
  dueDate: string | null
  done: boolean
  planned: boolean
  section: { id: string; kind: string; number: string | null; title: string } | null
}

const inDays = (count: number) => isoDay(addDays(localDay(), count))

async function setup(fields: Record<string, unknown> = { deadline: inDays(20) }) {
  const agent = await signUp()
  const projectId = await createProject(agent, fields)
  const base = `/api/projects/${projectId}/tasks`
  const tasks = async (): Promise<TaskView[]> => (await agent.get(base).expect(200)).body.tasks
  const plan = async () => (await tasks()).filter((task) => task.planned)
  const insights = async () => (await agent.get(`/api/projects/${projectId}/insights`).expect(200)).body
  return { agent, projectId, base, tasks, plan, insights }
}

describe('власні завдання', () => {
  it('створює, змінює, позначає виконаним і видаляє завдання', async () => {
    const { agent, base, tasks } = await setup()
    const created = await agent.post(base).send({ title: '  Показати керівнику перший розділ ', dueDate: inDays(3) }).expect(201)
    await agent.post(base).send({ title: 'Надрукувати роботу' }).expect(201)

    let list = await tasks()
    expect(list.map((task) => [task.title, task.dueDate, task.done, task.planned])).toEqual([
      ['Показати керівнику перший розділ', inDays(3), false, false],
      ['Надрукувати роботу', null, false, false],
    ])

    const id = created.body.task.id
    await agent.patch(`${base}/${id}`).send({ done: true, title: 'Показати керівнику', dueDate: '' }).expect(204)
    list = await tasks()
    expect(list[0]).toMatchObject({ title: 'Показати керівнику', dueDate: null, done: true })

    await agent.delete(`${base}/${id}`).expect(204)
    expect((await tasks()).map((task) => task.title)).toEqual(['Надрукувати роботу'])
    await agent.delete(`${base}/${id}`).expect(404)
  })

  it('відхиляє порожню назву й некоректну дату', async () => {
    const { agent, base } = await setup()
    expect((await agent.post(base).send({ title: '   ' })).status).toBe(400)
    const wrongDate = await agent.post(base).send({ title: 'Завдання', dueDate: '14.12.2026' })
    expect(wrongDate.status).toBe(400)
    expect(wrongDate.body.error).toBe('Некоректна дата')
  })

  it('не показує завдань чужої роботи', async () => {
    const { base } = await setup()
    const stranger = await signUp('Інший Студент')
    await stranger.get(base).expect(404)
    await stranger.post(base).send({ title: 'Чуже' }).expect(404)
    await stranger.post(`${base}/plan`).expect(404)
  })
})

describe('календарний план', () => {
  it('без терміну або з минулим терміном план не складається', async () => {
    const noDeadline = await setup({})
    const first = await noDeadline.agent.post(`${noDeadline.base}/plan`)
    expect(first.status).toBe(400)
    expect(first.body.error).toMatch(/вкажіть термін/)

    const late = await setup({ deadline: inDays(-1) })
    const second = await late.agent.post(`${late.base}/plan`)
    expect(second.status).toBe(400)
    expect(second.body.error).toMatch(/вже минув/)
  })

  it('складає кроки з усіх незавершених частин і розподіляє їх до терміну', async () => {
    const { agent, base, plan } = await setup()
    const res = await agent.post(`${base}/plan`).expect(201)
    const steps = await plan()

    // 19 частин шаблону без змісту плюс три завершальні кроки.
    expect(res.body.count).toBe(22)
    expect(steps).toHaveLength(22)
    expect(steps[0].title).toBe('Написати: 1.1 Вхідні дані для виконання проєкту')
    expect(steps[0].section?.number).toBe('1.1')
    expect(steps.at(-1)).toMatchObject({ title: 'Відрепетирувати доповідь із таймером', section: null, dueDate: inDays(20) })

    const dates = steps.map((step) => step.dueDate!)
    expect([...dates].sort()).toEqual(dates)
    expect(dates[0] > inDays(0)).toBe(true)
    expect(steps.every((step) => !step.done)).toBe(true)
  })

  it('не планує завершених частин', async () => {
    const { agent, projectId, base, plan } = await setup()
    const intro = (await getOutline(agent, projectId)).find((node) => node.kind === 'INTRO')!
    await agent.patch(`/api/projects/${projectId}/sections/${intro.id}`).send({ completed: true }).expect(200)

    await agent.post(`${base}/plan`).expect(201)
    expect((await plan()).some((step) => step.section?.id === intro.id)).toBe(false)
  })

  it('повторне складання замінює кроки плану й не чіпає власних завдань', async () => {
    const { agent, base, tasks, plan } = await setup()
    await agent.post(base).send({ title: 'Власне завдання' }).expect(201)
    await agent.post(`${base}/plan`).expect(201)
    const firstIds = (await plan()).map((step) => step.id)
    await agent.post(`${base}/plan`).expect(201)

    const all = await tasks()
    expect(all.filter((task) => task.planned)).toHaveLength(22)
    expect(all.filter((task) => !task.planned).map((task) => task.title)).toEqual(['Власне завдання'])
    expect(all.some((task) => firstIds.includes(task.id))).toBe(false)
  })

  it('позначка кроку та позначка розділу — одне й те саме', async () => {
    const { agent, projectId, base, plan } = await setup()
    await agent.post(`${base}/plan`).expect(201)
    const step = (await plan())[0]

    await agent.patch(`${base}/${step.id}`).send({ done: true }).expect(204)
    const section = flatten(await getOutline(agent, projectId)).find((node) => node.id === step.section!.id)!
    expect(section.completed).toBe(true)

    await agent.patch(`/api/projects/${projectId}/sections/${section.id}`).send({ completed: false }).expect(200)
    expect((await plan())[0].done).toBe(false)
  })

  it('після зміни порядку перераховує терміни невиконаних кроків', async () => {
    const { agent, base, plan } = await setup()
    await agent.post(`${base}/plan`).expect(201)
    const before = await plan()
    const moved = before.at(-4)!
    const ids = [moved.id, ...before.filter((step) => step.id !== moved.id).map((step) => step.id)]

    await agent.post(`${base}/reorder`).send({ ids }).expect(204)
    const after = await plan()
    expect(after.map((step) => step.id)).toEqual(ids)
    const dates = after.map((step) => step.dueDate!)
    expect([...dates].sort()).toEqual(dates)
    expect(after.at(-1)!.dueDate).toBe(inDays(20))
  })

  it('приймає лише повний перелік кроків плану', async () => {
    const { agent, base, plan } = await setup()
    await agent.post(`${base}/plan`).expect(201)
    const ids = (await plan()).map((step) => step.id)
    const own = await agent.post(base).send({ title: 'Власне завдання' }).expect(201)

    expect((await agent.post(`${base}/reorder`).send({ ids: ids.slice(1) })).status).toBe(400)
    expect((await agent.post(`${base}/reorder`).send({ ids: [ids[0], ...ids.slice(0, -1)] })).status).toBe(400)
    expect((await agent.post(`${base}/reorder`).send({ ids: [...ids.slice(1), own.body.task.id] })).status).toBe(400)
  })

  it('перепланування зсуває терміни після зміни дати здачі', async () => {
    const { agent, projectId, base, plan } = await setup()
    await agent.post(`${base}/plan`).expect(201)
    await agent.patch(`/api/projects/${projectId}`).send({ deadline: inDays(40) }).expect(200)
    expect((await plan()).at(-1)!.dueDate).toBe(inDays(20))

    await agent.post(`${base}/replan`).expect(204)
    expect((await plan()).at(-1)!.dueDate).toBe(inDays(40))
  })

  it('термін кроку плану не можна змінити вручну', async () => {
    const { agent, base, plan } = await setup()
    await agent.post(`${base}/plan`).expect(201)
    const step = (await plan())[0]
    const res = await agent.patch(`${base}/${step.id}`).send({ dueDate: inDays(1) })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/розраховуються автоматично/)
  })

  it('видалення розділу прибирає його крок із плану', async () => {
    const { agent, projectId, base, plan } = await setup()
    await agent.post(`${base}/plan`).expect(201)
    const step = (await plan())[0]
    await agent.delete(`/api/projects/${projectId}/sections/${step.section!.id}`).expect(204)
    expect((await plan()).some((item) => item.id === step.id)).toBe(false)
  })
})

describe('готовність, темп і поради', () => {
  it('зараховує написаний текст у готовність роботи', async () => {
    const { agent, projectId } = await setup()
    const intro = (await getOutline(agent, projectId)).find((node) => node.kind === 'INTRO')!
    // Вступ має вагу 9 зі 100, тобто за обсягу 30 сторінок очікує 4860 знаків.
    expect((intro as unknown as { targetChars: number }).targetChars).toBe(4860)

    await agent
      .patch(`/api/projects/${projectId}/sections/${intro.id}`)
      .send({ content: doc(paragraph('а'.repeat(2430))) })
      .expect(200)
    const project = (await agent.get(`/api/projects/${projectId}`).expect(200)).body.project
    expect(project.outline.find((node: { id: string }) => node.id === intro.id).progress).toBe(45)
    // 9 % ваги × 0,45 виконання ≈ 4 % усієї роботи.
    expect(project.progress).toBe(4)
  })

  it('перераховує очікуваний обсяг після зміни ваги розділу та цільового обсягу', async () => {
    const { agent, projectId } = await setup()
    const intro = (await getOutline(agent, projectId)).find((node) => node.kind === 'INTRO')!
    await agent.patch(`/api/projects/${projectId}/sections/${intro.id}`).send({ weight: 19 }).expect(200)
    await agent.patch(`/api/projects/${projectId}`).send({ targetPages: 55 }).expect(200)

    const updated = (await getOutline(agent, projectId)).find((node) => node.kind === 'INTRO')!
    // Сума ваг стала 110: 55 сторінок × 1800 знаків × 19 / 110.
    expect((updated as unknown as { targetChars: number }).targetChars).toBe(17100)

    expect((await agent.patch(`/api/projects/${projectId}/sections/${intro.id}`).send({ weight: 101 })).status).toBe(400)
    expect((await agent.patch(`/api/projects/${projectId}/sections/${intro.id}`).send({ weight: 1.5 })).status).toBe(400)
    expect((await agent.patch(`/api/projects/${projectId}`).send({ targetPages: 2 })).status).toBe(400)
  })

  it('веде журнал готовності для графіка темпу', async () => {
    const { agent, projectId, insights } = await setup()
    const first = (await insights()).pace
    expect(first.planned).toEqual([
      { day: inDays(0), value: 0 },
      { day: inDays(20), value: 100 },
    ])
    expect(first.actual).toEqual([{ day: inDays(0), value: 0 }])
    expect(first.daysLeft).toBe(20)
    expect(first.pagesPerDay).toBe(1.5)

    const intro = (await getOutline(agent, projectId)).find((node) => node.kind === 'INTRO')!
    await agent.patch(`/api/projects/${projectId}/sections/${intro.id}`).send({ completed: true }).expect(200)
    expect((await insights()).pace.actual).toEqual([{ day: inDays(0), value: 9 }])
  })

  it('радить спершу термін, потім план, потім наступний крок', async () => {
    const noDeadline = await setup({})
    expect((await noDeadline.insights()).advice[0].code).toBe('deadline-missing')

    const { agent, base, insights } = await setup()
    expect((await insights()).advice[0].code).toBe('plan-missing')

    await agent.post(`${base}/plan`).expect(201)
    const [first] = (await insights()).advice
    expect(first.code).toBe('next-plan-step')
    expect(first.title).toBe('Написати: 1.1 Вхідні дані для виконання проєкту')
    expect(first.link).toMatch(/^editor\//)
  })

  it('не віддає темп і поради чужої роботи', async () => {
    const { projectId } = await setup()
    const stranger = await signUp('Інший Студент')
    await stranger.get(`/api/projects/${projectId}/insights`).expect(404)
  })
})
