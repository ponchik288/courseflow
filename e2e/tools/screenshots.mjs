import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '@playwright/test'

/*
 * Робить знімки екрана сторінок застосунку для пояснювальної записки та презентації:
 *   node tools/screenshots.mjs <тека з project.json> <тека для знімків> [адреса застосунку]
 * Входить під обліковим записом із project.json, знаходить роботу за темою
 * й знімає основні сторінки у світлій темі. Графік темпу знімається з демонстраційної
 * роботи (seed/demo), бо в неї є історія готовності за кілька днів.
 */

const [contentDir, outDir, baseURL = 'http://localhost:5173'] = process.argv.slice(2)
if (!contentDir || !outDir) {
  console.error('Використання: node tools/screenshots.mjs <тека з project.json> <тека для знімків> [адреса]')
  process.exit(1)
}

const read = async (dir) => JSON.parse(await readFile(path.join(dir, 'project.json'), 'utf8'))
const config = await read(contentDir)
const demo = await read(path.resolve('../server/seed/demo'))

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' })
const context = await browser.newContext({
  baseURL,
  // Знімок удвічі ширший, ніж вищий: два такі рисунки вміщуються на одній сторінці А4.
  viewport: { width: 1280, height: 640 },
  deviceScaleFactor: 1.5,
  locale: 'uk-UA',
  colorScheme: 'light',
})
await context.addInitScript(() => localStorage.setItem('cf-theme', 'light'))
const page = await context.newPage()

await page.goto('/login')
await page.getByLabel('Електронна пошта').fill(config.user.email)
await page.getByLabel('Пароль').fill(config.user.password)
await page.getByRole('button', { name: 'Увійти' }).click()
await page.waitForURL('**/dashboard')

const { projects } = await (await page.request.get('/api/projects')).json()
const idOf = (topic) => {
  const project = projects.find((item) => item.topic === topic)
  if (!project) throw new Error(`Немає роботи з темою «${topic}»: спершу виконайте npm run seed`)
  return project.id
}
const main = idOf(config.project.topic)
const sample = idOf(demo.project.topic)

const { project } = await (await page.request.get(`/api/projects/${main}`)).json()
const flatten = (nodes) => nodes.flatMap((node) => [node, ...flatten(node.children)])
const section = flatten(project.outline).find((node) => node.number === '3.1')

const shots = [
  ['overview', `/projects/${main}`],
  ['outline', `/projects/${main}/outline`],
  ['editor', `/projects/${main}/editor/${section.id}`],
  ['sources', `/projects/${main}/sources`],
  ['review', `/projects/${main}/review`],
  ['export', `/projects/${main}/export`],
  ['defense', `/projects/${main}/defense`],
  ['tasks', `/projects/${sample}/tasks`],
]

for (const [name, url] of shots) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
  // Анімація появи сторінки й графік домальовуються після завантаження даних.
  await page.waitForTimeout(700)
  const file = path.join(outDir, `shot-${name}.png`)
  await page.screenshot({ path: file })
  console.log(file)
}
await browser.close()
