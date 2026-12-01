import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProject, doc, flatten, getOutline, paragraph, signUp } from '../test/helpers'

const CROSSREF_ITEM = {
  DOI: '10.1038/nature14539',
  URL: 'https://doi.org/10.1038/nature14539',
  type: 'journal-article',
  title: ['Deep learning'],
  author: [
    { given: 'Yann', family: 'LeCun' },
    { given: 'Yoshua', family: 'Bengio' },
    { given: 'Geoffrey', family: 'Hinton' },
  ],
  issued: { 'date-parts': [[2015, 5, 27]] },
  'container-title': ['Nature'],
  volume: '521',
  issue: '7553',
  page: '436-444',
}

/** Підміняє звернення до Crossref: тести не залежать від мережі. */
function mockCrossref(handler: (url: string) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => handler(String(input)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const citation = (...sourceIds: string[]) => ({ type: 'citation', attrs: { sourceIds, pages: '' } })

async function setup() {
  const agent = await signUp()
  const projectId = await createProject(agent)
  const base = `/api/projects/${projectId}/sources`
  const list = async () => (await agent.get(base).expect(200)).body
  const add = async (fields: Record<string, unknown>) => (await agent.post(base).send(fields).expect(201)).body.source.id as string
  return { agent, projectId, base, list, add }
}

afterEach(() => vi.unstubAllGlobals())

describe('бібліотека джерел', () => {
  it('додає джерело вручну й повертає його з готовим бібліографічним описом', async () => {
    const { base, agent, list } = await setup()
    await agent
      .post(base)
      .send({
        type: 'BOOK',
        title: 'Чистий код',
        authors: ['Мартін Р.'],
        city: 'Харків',
        publisher: 'Фабула',
        year: '2019',
        pages: '416',
        url: '',
      })
      .expect(201)

    const { sources, order } = await list()
    expect(order).toBe('CITATION')
    expect(sources).toHaveLength(1)
    expect(sources[0]).toMatchObject({
      number: 1,
      reference: 'Мартін Р. Чистий код. Харків : Фабула, 2019. 416 с.',
      url: null,
      citedIn: [],
    })
  })

  it('не приймає адресу з небезпечною схемою', async () => {
    const { base, agent } = await setup()
    const res = await agent.post(base).send({ title: 'Сторінка', url: 'javascript:alert(1)' })
    expect(res.status).toBe(400)
  })

  it('попереджає про дублікат і додає його лише на явну вимогу', async () => {
    const { base, agent, add, list } = await setup()
    const first = await add({ title: 'Clean Code: A Handbook of Agile Software Craftsmanship', year: 2008 })

    const duplicate = await agent.post(base).send({ title: 'clean code — a handbook of agile software craftsmanship' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.duplicateId).toBe(first)

    await agent
      .post(base)
      .send({ title: 'clean code — a handbook of agile software craftsmanship', force: true })
      .expect(201)
    expect((await list()).sources).toHaveLength(2)
  })

  it('два джерела з одним DOI не допускає навіть на вимогу', async () => {
    const { base, agent, add } = await setup()
    await add({ title: 'Deep learning', doi: '10.1038/nature14539' })

    const res = await agent.post(base).send({ title: 'Зовсім інша назва', doi: 'https://doi.org/10.1038/NATURE14539', force: true })
    expect(res.status).toBe(409)
  })

  it('оновлює лише передані поля й видаляє джерело', async () => {
    const { base, agent, add, list } = await setup()
    const id = await add({ type: 'BOOK', title: 'Алгоритми', authors: ['Бондар І. П.'], year: 2020 })

    await agent.patch(`${base}/${id}`).send({ note: 'Розділ 3 про сортування' }).expect(200)
    const [source] = (await list()).sources
    expect(source).toMatchObject({ note: 'Розділ 3 про сортування', type: 'BOOK', authors: ['Бондар І. П.'], year: 2020 })

    await agent.delete(`${base}/${id}`).expect(204)
    expect((await list()).sources).toEqual([])
    expect((await agent.delete(`${base}/${id}`)).status).toBe(404)
  })

  it('джерела чужої роботи недоступні', async () => {
    const { base, add } = await setup()
    const id = await add({ title: 'Приватне джерело' })
    const stranger = await signUp()

    expect((await stranger.get(base)).status).toBe(404)
    expect((await stranger.post(base).send({ title: 'Чуже' })).status).toBe(404)
    expect((await stranger.delete(`${base}/${id}`)).status).toBe(404)
  })
})

describe('нумерація джерел за посиланнями в тексті', () => {
  it('нумерує в порядку першого згадування та показує, де джерело цитується', async () => {
    const { agent, projectId, add, list } = await setup()
    const first = await add({ title: 'Додано першим' })
    const second = await add({ title: 'Додано другим' })
    const third = await add({ title: 'Ніде не згадано' })
    const nodes = flatten(await getOutline(agent, projectId))
    const intro = nodes.find((node) => node.kind === 'INTRO')!
    const later = nodes.find((node) => node.number === '2.1')!

    await agent
      .patch(`/api/projects/${projectId}/sections/${later.id}`)
      .send({ content: doc({ type: 'paragraph', content: [{ type: 'text', text: 'Текст' }, citation(first)] }) })
      .expect(200)
    await agent
      .patch(`/api/projects/${projectId}/sections/${intro.id}`)
      .send({ content: doc({ type: 'paragraph', content: [{ type: 'text', text: 'Вступ' }, citation(second, first)] }) })
      .expect(200)

    const { sources } = await list()
    expect(sources.map((source: { id: string }) => source.id)).toEqual([second, first, third])
    expect(sources[1].citedIn.map((section: { title: string }) => section.title)).toEqual(['Вступ', 'Опис предметної області'])
    expect(sources[2].citedIn).toEqual([])

    const context = (await agent.get(`/api/projects/${projectId}/sections/${later.id}`).expect(200)).body.citations
    expect(context).toEqual({ mode: 'CITATION', before: [second, first], rest: [third] })
  })

  it('перемикається на алфавітний порядок', async () => {
    const { agent, projectId, add, list } = await setup()
    await add({ title: 'Refactoring', authors: ['Fowler M.'] })
    await add({ title: 'Чистий код', authors: ['Мартін Р.'] })
    await add({ title: 'Алгоритми', authors: ['Бондар І. П.'] })

    await agent.patch(`/api/projects/${projectId}`).send({ sourceOrder: 'ALPHABET' }).expect(200)

    const { sources, order } = await list()
    expect(order).toBe('ALPHABET')
    expect(sources.map((source: { title: string }) => source.title)).toEqual(['Алгоритми', 'Чистий код', 'Refactoring'])
  })

  it('посилання на джерело не розриває слово під час підрахунку обсягу', async () => {
    const { agent, projectId, add } = await setup()
    const id = await add({ title: 'Джерело' })
    const intro = (await getOutline(agent, projectId)).find((node) => node.kind === 'INTRO')!
    const content = doc({ type: 'paragraph', content: [{ type: 'text', text: 'Так стверджує автор' }, citation(id), { type: 'text', text: '.' }] })

    const saved = await agent.patch(`/api/projects/${projectId}/sections/${intro.id}`).send({ content }).expect(200)
    expect(saved.body.section.wordCount).toBe(3)
    expect(paragraph('перевірка').type).toBe('paragraph')
  })
})

describe('пошук у Crossref', () => {
  it('шукає публікації й позначає ті, що вже є в бібліотеці', async () => {
    const { base, agent, add } = await setup()
    const existing = await add({ title: 'Deep learning', doi: '10.1038/nature14539' })
    const fetchMock = mockCrossref(() =>
      json({ message: { items: [CROSSREF_ITEM, { DOI: '10.1/other', title: ['Another paper'], type: 'journal-article' }] } }),
    )

    const res = await agent.get(`${base}/search`).query({ q: 'deep learning' }).expect(200)

    expect(String(fetchMock.mock.calls[0][0])).toContain('query.bibliographic=deep%20learning')
    expect(res.body.results).toHaveLength(2)
    expect(res.body.results[0]).toMatchObject({
      title: 'Deep learning',
      authors: ['LeCun Y.', 'Bengio Y.', 'Hinton G.'],
      year: 2015,
      existingId: existing,
    })
    expect(res.body.results[1].existingId).toBeNull()
  })

  it('недоступність Crossref дає зрозуміле повідомлення, а не падіння сервера', async () => {
    const { base, agent } = await setup()
    mockCrossref(() => {
      throw new TypeError('fetch failed')
    })
    const down = await agent.get(`${base}/search`).query({ q: 'deep learning' })
    expect(down.status).toBe(502)
    expect(down.body.error).toMatch(/недоступний/)

    mockCrossref(() => json({ status: 'error' }, 503))
    expect((await agent.get(`${base}/search`).query({ q: 'deep learning' })).status).toBe(502)

    expect((await agent.get(base)).status).toBe(200)
  })

  it('відхиляє надто короткий запит без звернення до Crossref', async () => {
    const { base, agent } = await setup()
    const fetchMock = mockCrossref(() => json({}))
    expect((await agent.get(`${base}/search`).query({ q: 'ab' })).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('додає джерело за DOI з метаданими Crossref', async () => {
    const { base, agent, list } = await setup()
    mockCrossref(() => json({ message: CROSSREF_ITEM }))

    await agent.post(`${base}/doi`).send({ doi: 'https://doi.org/10.1038/NATURE14539' }).expect(201)

    const [source] = (await list()).sources
    expect(source.reference).toBe(
      'LeCun Y., Bengio Y., Hinton G. Deep learning. Nature. 2015. Vol. 521, No 7553. P. 436–444. DOI: https://doi.org/10.1038/nature14539.',
    )
  })

  it('повторне додавання того самого DOI виявляє дублікат без звернення до Crossref', async () => {
    const { base, agent } = await setup()
    const fetchMock = mockCrossref(() => json({ message: CROSSREF_ITEM }))
    await agent.post(`${base}/doi`).send({ doi: '10.1038/nature14539' }).expect(201)

    const again = await agent.post(`${base}/doi`).send({ doi: 'doi:10.1038/NATURE14539' })
    expect(again.status).toBe(409)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('розрізняє неіснуючий DOI і рядок, який на DOI не схожий', async () => {
    const { base, agent } = await setup()
    mockCrossref(() => json({}, 404))

    expect((await agent.post(`${base}/doi`).send({ doi: '10.9999/missing' })).status).toBe(404)
    expect((await agent.post(`${base}/doi`).send({ doi: 'просто текст' })).status).toBe(400)
  })
})
