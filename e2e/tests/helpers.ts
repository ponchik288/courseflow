import { expect, type Page } from '@playwright/test'
import { STUB_PORT } from '../playwright.config'

export const TOPIC = 'Розробка програми для підтримки процесу написання курсової роботи'
export const DOI = '10.1038/nature14539'
/** Бібліографічний опис статті із заглушки Crossref у тому вигляді, в якому його складає застосунок. */
export const REFERENCE = 'LeCun Y., Bengio Y., Hinton G. Deep learning. Nature. 2015. Vol. 521, No 7553. P. 436–444.'

const PASSWORD = 'e2e-password-2026'
let counter = 0

/** Реєструє нового користувача через форму: кожен сценарій працює під власним обліковим записом. */
export async function register(page: Page, name = 'Тестовий Студент') {
  counter += 1
  const email = `e2e-${Date.now()}-${counter}@example.test`
  await page.goto('/register')
  await page.getByLabel('Імʼя').fill(name)
  await page.getByLabel('Електронна пошта').fill(email)
  await page.getByLabel('Пароль').fill(PASSWORD)
  await page.getByRole('button', { name: 'Зареєструватися' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  return { name, email }
}

/** Створює роботу через API, щоб сценарій одразу переходив до свого кроку. */
export async function createProject(page: Page, fields: Record<string, unknown> = {}): Promise<string> {
  const response = await page.request.post('/api/projects', { data: { topic: TOPIC, ...fields } })
  expect(response.status()).toBe(201)
  return (await response.json()).project.id
}

interface OutlineNode {
  id: string
  kind: string
  number: string | null
  title: string
  completed: boolean
  children: OutlineNode[]
}

export async function getProject(page: Page, projectId: string) {
  const response = await page.request.get(`/api/projects/${projectId}`)
  expect(response.status()).toBe(200)
  return (await response.json()).project as { progress: number; outline: OutlineNode[] }
}

/** Ідентифікатор частини роботи за її видом: INTRO, GLOSSARY тощо. */
export async function sectionId(page: Page, projectId: string, kind: string): Promise<string> {
  const { outline } = await getProject(page, projectId)
  const flatten = (nodes: OutlineNode[]): OutlineNode[] => nodes.flatMap((node) => [node, ...flatten(node.children)])
  return flatten(outline).find((node) => node.kind === kind)!.id
}

/** Поле редактора з текстом розділу. */
export const editorField = (page: Page) => page.getByRole('textbox', { name: /^Текст:/ })

/** Чекає, доки автозбереження донесе текст до сервера. */
export async function waitForSaved(page: Page, projectId: string, id: string, text: string) {
  await expect
    .poll(async () => {
      const response = await page.request.get(`/api/projects/${projectId}/sections/${id}`)
      return JSON.stringify((await response.json()).section.content ?? '')
    })
    .toContain(text)
}

/** Список використаних джерел на сторінці «Література». */
export const library = (page: Page) => page.getByRole('region', { name: 'Список використаних джерел' }).getByRole('listitem')

/** Вмикає й вимикає режим «Crossref недоступний» у заглушці. */
export async function setCrossref(page: Page, state: 'up' | 'down') {
  const response = await page.request.post(`http://localhost:${STUB_PORT}/__${state}`)
  expect(response.ok()).toBe(true)
}
