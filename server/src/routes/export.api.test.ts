import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { caption, createProject, doc, flatten, getOutline, paragraph, signUp, type Agent } from '../test/helpers'

interface Finding {
  code: string
  severity: string
  title: string
  text: string
  link: string
  terms?: string[]
}

async function setup(fields: Record<string, unknown> = {}) {
  const agent = await signUp()
  const projectId = await createProject(agent, fields)
  const base = `/api/projects/${projectId}`
  const review = async (): Promise<{ findings: Finding[]; summary: { errors: number; warnings: number; notes: number } }> =>
    (await agent.get(`${base}/review`).expect(200)).body
  const sectionId = async (kind: string) => flatten(await getOutline(agent, projectId)).find((node) => node.kind === kind)!.id
  const write = async (kind: string, content: unknown) =>
    agent.patch(`${base}/sections/${await sectionId(kind)}`).send({ content }).expect(200)
  return { agent, projectId, base, review, sectionId, write }
}

/** Завантажує файл як двійкові дані: supertest за замовчуванням читає лише текст і JSON. */
async function download(agent: Agent, url: string) {
  return agent
    .get(url)
    .buffer(true)
    .parse((response, callback) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => callback(null, Buffer.concat(chunks)))
    })
}

/** Найменший файл PNG, придатний для завантаження: підпис і заголовок із розмірами 400 × 200. */
function tinyPng(): Buffer {
  const data = Buffer.alloc(33)
  data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  data.writeUInt32BE(400, 16)
  data.writeUInt32BE(200, 20)
  return data
}

const TITLE_FIELDS = {
  university: 'Львівський національний університет імені Івана Франка',
  faculty: 'Електроніки та компʼютерних технологій',
  department: 'Системного проєктування',
  student: 'Шевченко Тарас Григорович',
  studentGroup: 'ФЕІ-35',
  supervisor: 'Франко І. Я.',
  supervisorTitle: 'доц.',
}

describe('перевірка готовності', () => {
  it('у новій роботі знаходить порожні частини, незаповнену титульну сторінку і відсутність джерел', async () => {
    const { review } = await setup()
    const { findings, summary } = await review()
    const codes = findings.map((finding) => finding.code)

    expect(codes).toContain('title-page')
    expect(codes).toContain('sources-missing')
    // Сімнадцять частин шаблону мають власний текст: усе, крім титульної сторінки, змісту і списку джерел.
    expect(codes.filter((code) => code === 'empty-part')).toHaveLength(17)
    expect(summary.errors).toBe(findings.filter((finding) => finding.severity === 'error').length)
    expect(summary.errors + summary.warnings + summary.notes).toBe(findings.length)
    // Спершу йдуть помилки.
    expect(findings[0].severity).toBe('error')
  })

  it('зауваження про титульну сторінку зникає після заповнення даних', async () => {
    const { agent, base, review } = await setup()
    await agent.patch(base).send(TITLE_FIELDS).expect(200)
    expect((await review()).findings.map((finding) => finding.code)).not.toContain('title-page')

    expect((await agent.patch(base).send({ year: 1800 })).status).toBe(400)
    await agent.patch(base).send({ year: '', studentFemale: true, city: 'Київ' }).expect(200)
    const project = (await agent.get(base).expect(200)).body.project
    expect(project).toMatchObject({ year: null, studentFemale: true, city: 'Київ', student: TITLE_FIELDS.student })
  })

  it('знаходить у тексті рисунок без згадки й посилання на видалене джерело', async () => {
    const { agent, base, review, write } = await setup()
    const source = await agent.post(`${base}/sources`).send({ type: 'BOOK', title: 'Чистий код', authors: ['Мартін Р.'], year: 2019 }).expect(201)
    const sourceId = source.body.source.id
    const image = await agent.post(`${base}/images`).set('Content-Type', 'image/png').send(tinyPng()).expect(201)

    await write(
      'INTRO',
      doc(
        { type: 'paragraph', content: [{ type: 'text', text: 'Якість коду важлива ' }, { type: 'citation', attrs: { sourceIds: [sourceId], pages: '' } }] },
        { type: 'image', attrs: { src: image.body.image.url } },
        caption('figure', 'Схема'),
      ),
    )
    let codes = (await review()).findings.map((finding) => finding.code)
    expect(codes).toContain('not-mentioned')
    expect(codes).toContain('book-pages')
    expect(codes).not.toContain('citation-broken')

    await agent.delete(`${base}/sources/${sourceId}`).expect(204)
    codes = (await review()).findings.map((finding) => finding.code)
    expect(codes).toContain('citation-broken')
    expect(codes).toContain('sources-missing')
  })

  it('додає знайдені скорочення до переліку умовних позначень', async () => {
    const { agent, base, review, write, sectionId } = await setup()
    await write('INTRO', doc(paragraph('Клієнт звертається до сервера через REST API і отримує JSON. Формат JSON зручний.')))

    const finding = (await review()).findings.find((item) => item.code === 'abbreviations')!
    expect(finding.terms).toEqual(['JSON', 'API', 'REST'])

    const added = await agent.post(`${base}/review/glossary`).send({ terms: finding.terms }).expect(200)
    expect(added.body).toEqual({ added: 3, sectionId: await sectionId('GLOSSARY') })

    const glossary = (await agent.get(`${base}/sections/${added.body.sectionId}`).expect(200)).body.section
    expect(JSON.stringify(glossary.content)).toContain('"text":"JSON – "')
    expect((await review()).findings.map((item) => item.code)).not.toContain('abbreviations')

    // Повторне додавання тих самих скорочень нічого не дублює.
    expect((await agent.post(`${base}/review/glossary`).send({ terms: ['API', 'JWT'] }).expect(200)).body.added).toBe(1)
    expect((await agent.post(`${base}/review/glossary`).send({ terms: [] })).status).toBe(400)
  })

  it('не показує перевірку чужої роботи', async () => {
    const { base } = await setup()
    const stranger = await signUp('Інший Студент')
    await stranger.get(`${base}/review`).expect(404)
    await stranger.post(`${base}/review/glossary`).send({ terms: ['API'] }).expect(404)
    await stranger.get(`${base}/export`).expect(404)
    await stranger.get(`${base}/export/docx`).expect(404)
  })
})

describe('експорт у DOCX', () => {
  it('повідомляє обсяг документа, назву файлу, стан перевірки та правила оформлення', async () => {
    const { agent, base } = await setup()
    let info = (await agent.get(`${base}/export`).expect(200)).body
    expect(info.fileName).toBe('Курсова робота.docx')
    // Кожна структурна частина починається з нової сторінки, тож навіть порожня робота займає понад десять.
    expect(info.pages).toBeGreaterThan(10)
    expect(info.review.errors).toBeGreaterThan(0)
    expect(info.rules.map((rule: { label: string }) => rule.label)).toEqual(
      expect.arrayContaining(['Шрифт', 'Поля', 'Номери сторінок']),
    )

    await agent.patch(base).send(TITLE_FIELDS).expect(200)
    info = (await agent.get(`${base}/export`).expect(200)).body
    expect(info.fileName).toBe('Курсова робота – Шевченко.docx')
  })

  it('віддає файл Word із титульною сторінкою, текстом, рисунком і списком джерел', async () => {
    const { agent, base, write } = await setup({ deadline: '2027-05-20' })
    await agent.patch(base).send(TITLE_FIELDS).expect(200)
    const source = await agent.post(`${base}/sources`).send({ type: 'BOOK', title: 'Чистий код', authors: ['Мартін Р.'], year: 2019, city: 'Харків', publisher: 'Фабула', pages: '416' }).expect(201)
    const image = await agent.post(`${base}/images`).set('Content-Type', 'image/png').send(tinyPng()).expect(201)
    await write(
      'INTRO',
      doc(
        { type: 'paragraph', content: [{ type: 'text', text: 'Схему показано на рис. 1 ' }, { type: 'citation', attrs: { sourceIds: [source.body.source.id], pages: '12' } }] },
        { type: 'image', attrs: { src: image.body.image.url } },
        caption('figure', 'Схема роботи'),
      ),
    )

    const res = await download(agent, `${base}/export/docx`)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('wordprocessingml.document')
    expect(res.headers['content-disposition']).toContain(`filename*=UTF-8''${encodeURIComponent('Курсова робота – Шевченко.docx')}`)

    const zip = await JSZip.loadAsync(res.body as Buffer)
    const xml = await zip.file('word/document.xml')!.async('string')
    const plain = xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    expect(plain).toContain('ЛЬВІВСЬКИЙ НАЦІОНАЛЬНИЙ УНІВЕРСИТЕТ ІМЕНІ ІВАНА ФРАНКА')
    expect(plain).toContain('Шевченко Тарас Григорович')
    expect(plain).toContain('Схему показано на рис. 1 [1, с. 12]')
    expect(plain).toContain('Рис. 1 – Схема роботи')
    expect(plain).toContain('1. Мартін Р. Чистий код. Харків : Фабула, 2019. 416 с.')
    expect(zip.file(/word\/media\/.+\.png/)).toHaveLength(1)
    // Рік на титульній сторінці береться з терміну здачі, якщо його не задано окремо.
    const footers = await Promise.all(zip.file(/word\/footer\d*\.xml/).map((file) => file.async('string')))
    expect(footers.join('')).toContain('Львів – 2027')
  })
})
