import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import {
  createProject,
  DOI,
  editorField,
  getProject,
  library,
  REFERENCE,
  register,
  sectionId,
  setCrossref,
  TOPIC,
  waitForSaved,
} from './helpers'

/** Дата через задану кількість днів у форматі полів дати. */
const inDays = (count: number) => new Date(Date.now() + count * 86_400_000).toISOString().slice(0, 10)

/*
 * Одинадцять сценаріїв тестування з пояснювальної записки. Кожен проходить у справжньому
 * браузері на зібраному застосунку: від натискання кнопки до запису в базі даних.
 */

test('1. Реєстрація користувача: створюється обліковий запис', async ({ page }) => {
  const { name, email } = await register(page, 'Олена Тестова')

  await expect(page.getByRole('heading', { name: 'Мої роботи' })).toBeVisible()
  await expect(page.getByText(name)).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()

  // Сесія зберігається: після перезавантаження користувач лишається в системі.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Мої роботи' })).toBeVisible()

  // Той самий адрес пошти вдруге зареєструвати не можна.
  const second = await page.request.post('/api/auth/register', {
    data: { name: 'Двійник', email, password: 'another-password-1' },
  })
  expect(second.status()).toBe(409)
})

test('2. Створення курсової: проєкт зберігається в базі даних', async ({ page }) => {
  await register(page)
  await page.getByRole('link', { name: 'Нова робота' }).first().click()
  await page.getByLabel('Тема роботи').fill(TOPIC)
  await page.getByLabel('Термін завершення').fill(inDays(30))
  await page.getByRole('button', { name: 'Створити роботу' }).click()

  await expect(page.getByRole('heading', { level: 1, name: TOPIC })).toBeVisible()
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]+$/)
  const projectId = page.url().split('/').pop()!

  // Робота збережена на сервері разом зі структурою з тринадцяти обовʼязкових частин і додатком.
  const project = await getProject(page, projectId)
  expect(project.outline).toHaveLength(14)
  expect(project.outline.filter((node) => node.kind === 'CHAPTER')).toHaveLength(4)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: TOPIC })).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: new RegExp(TOPIC) })).toBeVisible()
})

test('3. Видалення розділу: структура й нумерація оновлюються', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page)
  await page.goto(`/projects/${projectId}/outline`)

  await expect(page.getByRole('link', { name: 'Розділ 2. Теоретичні відомості' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Розділ 3. Реалізація проєкту' })).toBeVisible()

  await page.getByRole('link', { name: 'Розділ 2. Теоретичні відомості' }).hover()
  await page.getByRole('button', { name: 'Видалити «Теоретичні відомості»' }).click()
  const dialog = page.getByRole('dialog', { name: 'Видалити розділ?' })
  await expect(dialog).toContainText('і всіма підрозділами')
  await dialog.getByRole('button', { name: 'Видалити' }).click()

  // Наступні розділи зсунулися на один номер разом зі своїми підрозділами.
  await expect(page.getByRole('link', { name: 'Розділ 2. Реалізація проєкту' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Розділ 3. Тестування' })).toBeVisible()
  await expect(page.getByRole('link', { name: /^2\.1 Архітектура та вибір технологій/ })).toBeVisible()
  await expect(page.getByText('Теоретичні відомості')).toHaveCount(0)

  const { outline } = await getProject(page, projectId)
  expect(outline.filter((node) => node.kind === 'CHAPTER').map((node) => `${node.number} ${node.title}`)).toEqual([
    '1 Постановка завдання',
    '2 Реалізація проєкту',
    '3 Тестування',
  ])
})

test('4. Перезавантаження редактора: збережений текст відновлюється', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page)
  const intro = await sectionId(page, projectId, 'INTRO')
  const text = 'Актуальність теми зумовлена потребою впорядкувати роботу над курсовою.'

  await page.goto(`/projects/${projectId}/editor/${intro}`)
  await editorField(page).click()
  await page.keyboard.type(text)
  await waitForSaved(page, projectId, intro, text)

  await page.reload()
  await expect(editorField(page)).toContainText(text)
  // Обсяг тексту збережено разом із ним і показано під аркушем.
  await expect(page.getByText(/8 слів · 70 знаків/)).toBeVisible()
})

test('5. Пошук публікації: отримуються метадані з Crossref', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page)
  await page.goto(`/projects/${projectId}/sources`)

  await page.getByLabel('Пошук публікацій або DOI').fill('deep learning')
  await page.getByRole('button', { name: 'Знайти публікації' }).click()

  const result = page.getByRole('listitem').filter({ hasText: 'DOI: 10.1038/nature14539' })
  await expect(result).toContainText('Deep learning')
  await expect(result).toContainText('LeCun Y., Bengio Y., Hinton G.')
  await expect(result).toContainText('2015')
  await expect(result).toContainText('Nature')

  await result.getByRole('button', { name: 'Додати' }).click()
  await expect(result).toContainText('У бібліотеці')
  await expect(library(page)).toHaveCount(1)
  await expect(library(page).first()).toContainText(REFERENCE)
})

test('6. Повторне додавання DOI: дублікат виявляється', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page)
  await page.goto(`/projects/${projectId}/sources`)
  const search = page.getByLabel('Пошук публікацій або DOI')

  await search.fill(DOI)
  await page.getByRole('button', { name: 'Додати за DOI' }).click()
  await expect(library(page)).toHaveCount(1)

  // Той самий DOI, записаний як адреса: застосунок зводить обидва записи до одного вигляду.
  await search.fill(`https://doi.org/${DOI.toUpperCase()}`)
  await page.getByRole('button', { name: 'Додати за DOI' }).click()
  await expect(page.getByRole('alert')).toContainText('Схоже джерело вже є в бібліотеці: «Deep learning»')
  await expect(library(page)).toHaveCount(1)
})

test('7. Видалення цитованого джерела: застосунок попереджає про порушене посилання', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page)
  const intro = await sectionId(page, projectId, 'INTRO')
  expect((await page.request.post(`/api/projects/${projectId}/sources/doi`, { data: { doi: DOI } })).status()).toBe(201)

  // Посилання на джерело в тексті вступу.
  await page.goto(`/projects/${projectId}/editor/${intro}`)
  await editorField(page).click()
  await page.keyboard.type('Глибинне навчання описано в оглядовій статті')
  await page.getByRole('button', { name: 'Посилання на джерело' }).click()
  const picker = page.getByRole('dialog', { name: 'Посилання на джерело' })
  await picker.getByRole('checkbox', { name: /Deep learning/ }).check()
  await picker.getByRole('button', { name: 'Вставити' }).click()
  const citation = editorField(page).locator('span[data-citation]')
  await expect(citation).toHaveAttribute('data-label', '[1]')
  await waitForSaved(page, projectId, intro, '"citation"')

  // Перед видаленням застосунок показує, де на джерело посилаються.
  await page.goto(`/projects/${projectId}/sources`)
  await expect(library(page).first()).toContainText('Цитується: Вступ')
  await page.getByRole('button', { name: 'Видалити джерело 1' }).click()
  const dialog = page.getByRole('dialog', { name: 'Видалити джерело?' })
  await expect(dialog).toContainText('На це джерело є посилання в тексті: Вступ')
  await expect(dialog).toContainText('зʼявиться «[?]»')
  await dialog.getByRole('button', { name: 'Видалити' }).click()
  await expect(page.getByText('У бібліотеці ще немає джерел')).toBeVisible()

  // Порушене посилання видно і в тексті, і в перевірці готовності.
  await page.goto(`/projects/${projectId}/editor/${intro}`)
  await expect(editorField(page).locator('span[data-citation]')).toHaveAttribute('data-label', '[?]')
  await page.goto(`/projects/${projectId}/review`)
  await expect(page.getByText('Посилання на видалене джерело: Вступ')).toBeVisible()
})

test('8. Завершення завдання: готовність роботи оновлюється', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page, { deadline: inDays(10) })
  expect((await getProject(page, projectId)).progress).toBe(0)

  await page.goto(`/projects/${projectId}/tasks`)
  await page.getByRole('button', { name: /^Скласти план до/ }).click()
  const steps = page.getByRole('region', { name: 'Календарний план' }).getByRole('listitem')
  await expect(steps).toHaveCount(22)

  await page.getByRole('checkbox', { name: /^Виконано: Написати: 1\.1/ }).check()
  await expect(page.getByText('Виконано 1 з 22 кроків')).toBeVisible()

  // Крок плану привʼязаний до підрозділу 1.1 з вагою 5 зі 100: готовність стає 5 %.
  await expect.poll(async () => (await getProject(page, projectId)).progress).toBe(5)
  const { outline } = await getProject(page, projectId)
  expect(outline.find((node) => node.number === '1')!.children[0].completed).toBe(true)

  await page.goto(`/projects/${projectId}`)
  await expect(page.getByText('5%', { exact: true }).first()).toBeVisible()
})

test('9. Експорт роботи: створюється коректний документ DOCX', async ({ page }) => {
  await register(page)
  const projectId = await createProject(page)
  const intro = await sectionId(page, projectId, 'INTRO')
  await page.request.patch(`/api/projects/${projectId}`, {
    data: { university: 'Львівський національний університет імені Івана Франка', student: 'Шевченко Тарас', studentGroup: 'ФЕІ-35' },
  })
  await page.request.patch(`/api/projects/${projectId}/sections/${intro}`, {
    data: { content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Текст вступу для експорту.' }] }] } },
  })

  await page.goto(`/projects/${projectId}/export`)
  await expect(page.getByText('Курсова робота – Шевченко.docx')).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Завантажити DOCX' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('Курсова робота – Шевченко.docx')

  // Файл DOCX — це архів ZIP із розміткою документа: перевіряємо і формат, і вміст.
  const zip = await JSZip.loadAsync(await readFile(await download.path()))
  const body = await zip.file('word/document.xml')!.async('string')
  const styles = await zip.file('word/styles.xml')!.async('string')
  const plain = body.replace(/<[^>]+>/g, ' ')
  expect(plain).toContain('ЛЬВІВСЬКИЙ НАЦІОНАЛЬНИЙ УНІВЕРСИТЕТ ІМЕНІ ІВАНА ФРАНКА')
  expect(plain).toContain('КУРСОВА РОБОТА')
  expect(plain).toContain(`«${TOPIC}»`)
  expect(plain).toContain('Текст вступу для експорту.')
  expect(plain).toContain('РОЗДІЛ 1. ПОСТАНОВКА ЗАВДАННЯ')
  // Оформлення з вимог: аркуш А4, поля 20/10/20/30 мм, Times New Roman 14 пт.
  expect(body).toMatch(/<w:pgSz w:w="11906" w:h="16838"/)
  expect(body).toMatch(/<w:pgMar w:top="1134" w:right="567" w:bottom="1134" w:left="1701"/)
  expect(styles).toContain('w:ascii="Times New Roman"')
  expect(styles).toContain('<w:sz w:val="28"/>')
})

test('10. Запит до чужого проєкту: у доступі відмовлено', async ({ page, browser }) => {
  await register(page, 'Власниця Роботи')
  const projectId = await createProject(page)

  const strangerContext = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/') })
  const stranger = await strangerContext.newPage()
  await register(stranger, 'Сторонній Студент')

  // Чужа робота виглядає як неіснуюча: ні сторінка, ні API не розкривають, що вона є.
  await stranger.goto(`/projects/${projectId}`)
  await expect(stranger.getByRole('heading', { name: 'Роботу не знайдено' })).toBeVisible()
  await stranger.goto(`/projects/${projectId}/editor`)
  await expect(stranger.getByRole('heading', { name: 'Роботу не знайдено' })).toBeVisible()

  expect((await stranger.request.get(`/api/projects/${projectId}`)).status()).toBe(404)
  expect((await stranger.request.patch(`/api/projects/${projectId}`, { data: { topic: 'Перехоплена робота' } })).status()).toBe(404)
  expect((await stranger.request.delete(`/api/projects/${projectId}`)).status()).toBe(404)
  expect((await stranger.request.get(`/api/projects/${projectId}/export/docx`)).status()).toBe(404)
  await strangerContext.close()

  // Без входу API відповідає, що потрібна авторизація.
  const anonymous = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/') })
  expect((await anonymous.request.get(`/api/projects/${projectId}`)).status()).toBe(401)
  await anonymous.close()

  await page.goto(`/projects/${projectId}`)
  await expect(page.getByRole('heading', { level: 1, name: TOPIC })).toBeVisible()
})

test.describe('коли Crossref недоступний', () => {
  test.afterEach(async ({ page }) => setCrossref(page, 'up'))

  test('11. Недоступність Crossref: повідомлення про помилку без падіння системи', async ({ page }) => {
    await register(page)
    const projectId = await createProject(page)
    await setCrossref(page, 'down')
    await page.goto(`/projects/${projectId}/sources`)

    await page.getByLabel('Пошук публікацій або DOI').fill('deep learning')
    await page.getByRole('button', { name: 'Знайти публікації' }).click()
    await expect(page.getByRole('alert')).toContainText('Сервіс пошуку публікацій зараз недоступний')

    await page.getByLabel('Пошук публікацій або DOI').fill(DOI)
    await page.getByRole('button', { name: 'Додати за DOI' }).click()
    await expect(page.getByRole('alert')).toContainText('додайте джерело вручну')

    // Решта застосунку працює: джерело можна додати вручну, як і радить повідомлення.
    await page.getByRole('button', { name: 'Додати вручну' }).click()
    const form = page.getByRole('dialog', { name: 'Джерело' })
    await form.getByLabel('Назва').fill('Чистий код')
    await form.getByLabel('Автори').fill('Мартін Р.')
    await form.getByLabel('Рік').fill('2019')
    await form.getByRole('button', { name: 'Додати', exact: true }).click()
    await expect(library(page)).toHaveCount(1)
    await expect(library(page).first()).toContainText('Мартін Р. Чистий код')
  })
})
