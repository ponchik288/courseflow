import { describe, expect, it } from 'vitest'
import { createProject, signUp } from '../test/helpers'

interface Slide {
  id: string
  title: string
  content: string
  speech: string
  words: number
  seconds: number
}

interface Question {
  id: string
  text: string
  answer: string
  prepared: boolean
}

interface Defense {
  minutes: number
  wordsPerMinute: number
  slides: Slide[]
  questions: Question[]
  rehearsals: { id: string; seconds: number; limitSeconds: number }[]
}

async function setup() {
  const agent = await signUp()
  const projectId = await createProject(agent, { supervisor: 'Франко І. Я.' })
  const base = `/api/projects/${projectId}/defense`
  const defense = async (): Promise<Defense> => (await agent.get(base).expect(200)).body
  return { agent, projectId, base, defense }
}

describe('план слайдів і доповідь', () => {
  it('нова робота не має слайдів, запитань і репетицій, а на доповідь відведено сім хвилин', async () => {
    const { defense } = await setup()
    expect(await defense()).toEqual({ minutes: 7, wordsPerMinute: 120, slides: [], questions: [], rehearsals: [] })
  })

  it('створює план із 12 слайдів і не перезаписує його без підтвердження', async () => {
    const { agent, base, defense } = await setup()
    expect((await agent.post(`${base}/slides/template`).expect(201)).body.count).toBe(12)

    let { slides } = await defense()
    expect(slides).toHaveLength(12)
    expect(slides[0].title).toBe('Титульний слайд')
    expect(slides[0].content).toContain('Науковий керівник: Франко І. Я.')

    await agent.patch(`${base}/slides/${slides[1].id}`).send({ speech: 'Мій текст' }).expect(204)
    const conflict = await agent.post(`${base}/slides/template`)
    expect(conflict.status).toBe(409)
    expect((await defense()).slides[1].speech).toBe('Мій текст')

    await agent.post(`${base}/slides/template`).send({ replace: true }).expect(201)
    slides = (await defense()).slides
    expect(slides).toHaveLength(12)
    expect(slides[1].speech).toBe('')
  })

  it('рахує тривалість слайда з тексту доповіді', async () => {
    const { agent, base, defense } = await setup()
    await agent.post(`${base}/slides/template`).expect(201)
    const [first] = (await defense()).slides
    await agent.patch(`${base}/slides/${first.id}`).send({ title: 'Вітання', speech: 'слово '.repeat(60) }).expect(204)

    expect((await defense()).slides[0]).toMatchObject({ title: 'Вітання', words: 60, seconds: 30 })
    expect((await agent.patch(`${base}/slides/${first.id}`).send({ title: '  ' })).status).toBe(400)
    await agent.patch(`${base}/slides/no-such-slide`).send({ title: 'Слайд' }).expect(404)
  })

  it('додає, переставляє й видаляє слайди', async () => {
    const { agent, base, defense } = await setup()
    for (const title of ['Перший', 'Другий', 'Третій']) await agent.post(`${base}/slides`).send({ title }).expect(201)
    let slides = (await defense()).slides
    expect(slides.map((slide) => slide.title)).toEqual(['Перший', 'Другий', 'Третій'])

    const ids = [slides[2].id, slides[0].id, slides[1].id]
    await agent.post(`${base}/slides/reorder`).send({ ids }).expect(204)
    expect((await defense()).slides.map((slide) => slide.title)).toEqual(['Третій', 'Перший', 'Другий'])
    expect((await agent.post(`${base}/slides/reorder`).send({ ids: ids.slice(1) })).status).toBe(400)
    expect((await agent.post(`${base}/slides/reorder`).send({ ids: [ids[0], ids[0], ids[1]] })).status).toBe(400)

    await agent.delete(`${base}/slides/${ids[0]}`).expect(204)
    await agent.delete(`${base}/slides/${ids[0]}`).expect(404)
    slides = (await defense()).slides
    expect(slides.map((slide) => slide.title)).toEqual(['Перший', 'Другий'])
  })
})

describe('запитання комісії', () => {
  it('додає типові запитання без повторів і зберігає відповіді', async () => {
    const { agent, base, defense } = await setup()
    await agent.post(`${base}/questions`).send({ text: 'Чому саме PostgreSQL?' }).expect(201)
    expect((await agent.post(`${base}/questions/template`).expect(201)).body.count).toBe(10)
    expect((await agent.post(`${base}/questions/template`).expect(201)).body.count).toBe(0)

    let { questions } = await defense()
    expect(questions).toHaveLength(11)
    expect(questions[0].text).toBe('Чому саме PostgreSQL?')
    expect(questions[1].text).toBe('Яку проблему розвʼязує ваша програма і хто нею користуватиметься?')

    await agent.patch(`${base}/questions/${questions[0].id}`).send({ answer: 'Бо реляційна модель.', prepared: true }).expect(204)
    questions = (await defense()).questions
    expect(questions[0]).toMatchObject({ answer: 'Бо реляційна модель.', prepared: true })

    await agent.delete(`${base}/questions/${questions[0].id}`).expect(204)
    expect((await defense()).questions).toHaveLength(10)
    expect((await agent.post(`${base}/questions`).send({ text: '?' })).status).toBe(400)
  })
})

describe('репетиції', () => {
  it('зберігає тривалість репетиції разом із чинним лімітом часу', async () => {
    const { agent, projectId, base, defense } = await setup()
    await agent.post(`${base}/rehearsals`).send({ seconds: 512 }).expect(201)
    await agent.patch(`/api/projects/${projectId}`).send({ defenseMinutes: 10 }).expect(200)
    await agent.post(`${base}/rehearsals`).send({ seconds: 430 }).expect(201)

    const { minutes, rehearsals } = await defense()
    expect(minutes).toBe(10)
    // Найновіша репетиція стоїть першою.
    expect(rehearsals.map(({ seconds, limitSeconds }) => [seconds, limitSeconds])).toEqual([
      [430, 600],
      [512, 420],
    ])

    expect((await agent.post(`${base}/rehearsals`).send({ seconds: 0 })).status).toBe(400)
    expect((await agent.patch(`/api/projects/${projectId}`).send({ defenseMinutes: 0 })).status).toBe(400)
  })
})

describe('доступ', () => {
  it('не показує й не змінює підготовку до захисту чужої роботи', async () => {
    const { agent, base, defense } = await setup()
    await agent.post(`${base}/slides`).send({ title: 'Мій слайд' }).expect(201)
    const [slide] = (await defense()).slides

    const stranger = await signUp('Інший Студент')
    await stranger.get(base).expect(404)
    await stranger.post(`${base}/slides/template`).expect(404)
    await stranger.patch(`${base}/slides/${slide.id}`).send({ title: 'Чуже' }).expect(404)
    await stranger.post(`${base}/rehearsals`).send({ seconds: 60 }).expect(404)
    expect((await defense()).slides[0].title).toBe('Мій слайд')
  })
})
