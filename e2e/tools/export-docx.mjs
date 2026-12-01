import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

/*
 * Завантажує документ Word для роботи, описаної у project.json:
 *   node tools/export-docx.mjs <тека з project.json> <файл.docx> [адреса API]
 * Робить те саме, що кнопка «Завантажити DOCX» на сторінці експорту.
 */

const [contentDir, output, api = 'http://localhost:3001/api'] = process.argv.slice(2)
if (!contentDir || !output) {
  console.error('Використання: node tools/export-docx.mjs <тека з project.json> <файл.docx> [адреса API]')
  process.exit(1)
}

const config = JSON.parse(await readFile(path.join(contentDir, 'project.json'), 'utf8'))

const login = await fetch(`${api}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: config.user.email, password: config.user.password }),
})
if (!login.ok) throw new Error(`Вхід не вдався: ${login.status}`)
const cookie = login.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ')
const get = (url) => fetch(`${api}${url}`, { headers: { Cookie: cookie } })

const { projects } = await (await get('/projects')).json()
const project = projects.find((item) => item.topic === config.project.topic)
if (!project) throw new Error(`Немає роботи з темою «${config.project.topic}»`)

const info = await (await get(`/projects/${project.id}/export`)).json()
const file = await get(`/projects/${project.id}/export/docx`)
if (!file.ok) throw new Error(`Експорт не вдався: ${file.status}`)
await writeFile(output, Buffer.from(await file.arrayBuffer()))
console.log(`${output}: ≈ ${info.pages} стор., помилок перевірки: ${info.review.errors}, попереджень: ${info.review.warnings}`)
