import { describe, expect, it } from 'vitest'
import { caption, createProject, doc, flatten, getOutline, paragraph, signUp, type Agent } from '../test/helpers'

async function setup() {
  const agent = await signUp()
  const projectId = await createProject(agent)
  const base = `/api/projects/${projectId}/sections`
  const outline = () => getOutline(agent, projectId)
  return { agent, projectId, base, outline }
}

const chapters = (nodes: Awaited<ReturnType<typeof getOutline>>) =>
  nodes.filter((node) => node.kind === 'CHAPTER').map((node) => `${node.number} ${node.title}`)

async function addSection(agent: Agent, base: string, body: Record<string, unknown>): Promise<string> {
  const res = await agent.post(base).send(body).expect(201)
  return res.body.section.id
}

describe('структура роботи', () => {
  it('новий розділ стає після останнього розділу, а не в кінець роботи', async () => {
    const { agent, base, outline } = await setup()
    await addSection(agent, base, { kind: 'CHAPTER', title: 'Економічне обґрунтування' })

    const nodes = await outline()
    expect(chapters(nodes).at(-1)).toBe('5 Економічне обґрунтування')
    const kinds = nodes.map((node) => node.kind)
    expect(kinds.indexOf('CONCLUSION')).toBeGreaterThan(kinds.lastIndexOf('CHAPTER'))
  })

  it('новий додаток отримує наступну літеру', async () => {
    const { agent, base, outline } = await setup()
    await addSection(agent, base, { kind: 'APPENDIX', title: 'Знімки екрана' })

    const appendices = (await outline()).filter((node) => node.kind === 'APPENDIX')
    expect(appendices.map((node) => node.number)).toEqual(['А', 'Б'])
  })

  it('дозволяє три рівні вкладеності й відмовляє в четвертому', async () => {
    const { agent, base, outline } = await setup()
    const subsection = flatten(await outline()).find((node) => node.number === '1.1')!
    const third = await addSection(agent, base, { kind: 'SUBSECTION', parentId: subsection.id, title: 'Пункт' })

    expect(flatten(await outline()).find((node) => node.id === third)?.number).toBe('1.1.1')

    const fourth = await agent.post(base).send({ kind: 'SUBSECTION', parentId: third, title: 'Підпункт' })
    expect(fourth.status).toBe(400)
    expect(fourth.body.error).toMatch(/трьох рівнів/)
  })

  it('не дозволяє додати підрозділ до вступу або розділ усередину розділу', async () => {
    const { agent, base, outline } = await setup()
    const nodes = await outline()
    const intro = nodes.find((node) => node.kind === 'INTRO')!
    const chapter = nodes.find((node) => node.kind === 'CHAPTER')!

    expect((await agent.post(base).send({ kind: 'SUBSECTION', parentId: intro.id, title: 'Зайве' })).status).toBe(400)
    expect((await agent.post(base).send({ kind: 'CHAPTER', parentId: chapter.id, title: 'Зайве' })).status).toBe(400)
    expect((await agent.post(base).send({ kind: 'CHAPTER', title: '   ' })).status).toBe(400)
  })

  it('обовʼязкові частини не можна перейменувати чи видалити, а розділи можна', async () => {
    const { agent, base, outline } = await setup()
    const nodes = await outline()
    const intro = nodes.find((node) => node.kind === 'INTRO')!
    const chapter = nodes.find((node) => node.kind === 'CHAPTER')!

    expect((await agent.patch(`${base}/${intro.id}`).send({ title: 'Передмова' })).status).toBe(400)
    expect((await agent.delete(`${base}/${intro.id}`)).status).toBe(400)

    await agent.patch(`${base}/${chapter.id}`).send({ title: 'Аналіз завдання' }).expect(200)
    expect(chapters(await outline())[0]).toBe('1 Аналіз завдання')
  })

  it('після видалення розділу нумерація зсувається, а його підрозділи зникають', async () => {
    const { agent, base, outline } = await setup()
    const first = (await outline()).find((node) => node.number === '1')!

    await agent.delete(`${base}/${first.id}`).expect(204)

    const nodes = await outline()
    expect(chapters(nodes)).toEqual(['1 Теоретичні відомості', '2 Реалізація проєкту', '3 Тестування'])
    expect(flatten(nodes).some((node) => node.title === 'Вхідні дані для виконання проєкту')).toBe(false)
  })

  it('переставляє розділи й не зсуває частини з фіксованим місцем', async () => {
    const { agent, base, outline } = await setup()
    const before = await outline()
    const ids = before.filter((node) => node.kind === 'CHAPTER').map((node) => node.id)

    await agent
      .post(`${base}/reorder`)
      .send({ ids: [ids[3], ids[0], ids[1], ids[2]] })
      .expect(204)

    const after = await outline()
    expect(chapters(after)).toEqual([
      '1 Тестування',
      '2 Постановка завдання',
      '3 Теоретичні відомості',
      '4 Реалізація проєкту',
    ])
    const fixed = (nodes: typeof after) => nodes.filter((node) => node.kind !== 'CHAPTER').map((node) => node.kind)
    expect(fixed(after)).toEqual(fixed(before))
    expect(after.map((node) => node.kind)).toEqual(before.map((node) => node.kind))
  })

  it('відмовляється переставляти розділи різного виду або чужі', async () => {
    const { agent, base, outline } = await setup()
    const nodes = await outline()
    const chapter = nodes.find((node) => node.kind === 'CHAPTER')!
    const appendix = nodes.find((node) => node.kind === 'APPENDIX')!

    expect((await agent.post(`${base}/reorder`).send({ ids: [chapter.id, appendix.id] })).status).toBe(400)
    expect((await agent.post(`${base}/reorder`).send({ ids: [chapter.id, 'unknown'] })).status).toBe(400)
  })
})

describe('текст розділу', () => {
  it('зберігає текст і рахує його обсяг та підписи', async () => {
    const { agent, base, outline } = await setup()
    const section = flatten(await outline()).find((node) => node.number === '3.1')!
    const content = doc(
      paragraph('Застосунок має клієнт-серверну архітектуру.'),
      caption('table', 'Обрані технології'),
      { type: 'table', content: [] },
      { type: 'image', attrs: { src: '/x.png' } },
      caption('figure', 'Схема'),
    )

    const saved = await agent.patch(`${base}/${section.id}`).send({ content }).expect(200)
    expect(saved.body.section).toMatchObject({ charCount: 65, wordCount: 7 })

    const loaded = await agent.get(`${base}/${section.id}`).expect(200)
    expect(loaded.body.section.content).toEqual(content)
    expect(loaded.body.section.number).toBe('3.1')
    expect(loaded.body.section.hint).toMatch(/Архітектура рішення/)
  })

  it('продовжує нумерацію рисунків у наступному підрозділі того самого розділу', async () => {
    const { agent, base, outline } = await setup()
    const nodes = flatten(await outline())
    const first = nodes.find((node) => node.number === '3.1')!
    const second = nodes.find((node) => node.number === '3.2')!
    const other = nodes.find((node) => node.number === '4.1')!
    await agent
      .patch(`${base}/${first.id}`)
      .send({ content: doc(caption('figure', 'Перший'), caption('figure', 'Другий'), caption('table', 'Таблиця')) })
      .expect(200)

    const inSameChapter = await agent.get(`${base}/${second.id}`).expect(200)
    expect(inSameChapter.body.numbering).toEqual({
      prefix: '3',
      before: { figure: 2, table: 1, listing: 0 },
      elsewhere: { figure: 2, table: 1, listing: 0 },
    })

    const inNextChapter = await agent.get(`${base}/${other.id}`).expect(200)
    expect(inNextChapter.body.numbering.prefix).toBe('4')
    expect(inNextChapter.body.numbering.before).toEqual({ figure: 0, table: 0, listing: 0 })
  })

  it('не приймає текст для змісту й пошкоджений вміст', async () => {
    const { agent, base, outline } = await setup()
    const nodes = await outline()
    const contents = nodes.find((node) => node.kind === 'CONTENTS')!
    const intro = nodes.find((node) => node.kind === 'INTRO')!

    expect((await agent.patch(`${base}/${contents.id}`).send({ content: doc() })).status).toBe(400)
    expect((await agent.patch(`${base}/${intro.id}`).send({ content: { type: 'paragraph' } })).status).toBe(400)
  })

  it('розділи чужої роботи недоступні', async () => {
    const { base, outline } = await setup()
    const stranger = await signUp()
    const intro = (await outline()).find((node) => node.kind === 'INTRO')!

    expect((await stranger.get(`${base}/${intro.id}`)).status).toBe(404)
    expect((await stranger.patch(`${base}/${intro.id}`).send({ completed: true })).status).toBe(404)
    expect((await stranger.post(base).send({ kind: 'CHAPTER', title: 'Чужий розділ' })).status).toBe(404)
  })
})

describe('зображення', () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

  it('зберігає PNG і віддає його власникові з правильним типом', async () => {
    const { agent, projectId } = await setup()
    const upload = await agent
      .post(`/api/projects/${projectId}/images`)
      .set('Content-Type', 'image/png')
      .send(PNG)
      .expect(201)

    const image = await agent.get(upload.body.image.url).expect(200)
    expect(image.headers['content-type']).toBe('image/png')
    expect(Buffer.compare(image.body, PNG)).toBe(0)
  })

  it('визначає тип за вмістом файлу, а не за заголовком запиту', async () => {
    const { agent, projectId } = await setup()
    const res = await agent
      .post(`/api/projects/${projectId}/images`)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<script>alert(1)</script>'))

    expect(res.status).toBe(415)
  })

  it('не віддає зображення іншому користувачеві', async () => {
    const { agent, projectId } = await setup()
    const stranger = await signUp()
    const upload = await agent.post(`/api/projects/${projectId}/images`).set('Content-Type', 'image/png').send(PNG)

    expect((await stranger.get(upload.body.image.url)).status).toBe(404)
  })
})
