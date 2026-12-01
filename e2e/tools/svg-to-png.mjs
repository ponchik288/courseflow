import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '@playwright/test'

/*
 * Перетворює схеми SVG на рисунки PNG для вставлення в текст роботи:
 *   node tools/svg-to-png.mjs <файл.svg> <файл.png> [масштаб]
 * Рисунок знімається у браузері, тому шрифти й кирилиця виглядають так само, як на екрані.
 * Масштаб 2 (типовий) дає чіткий рисунок для друку.
 */

const [input, output, scaleArg] = process.argv.slice(2)
if (!input || !output) {
  console.error('Використання: node tools/svg-to-png.mjs <файл.svg> <файл.png> [масштаб]')
  process.exit(1)
}

const svg = await readFile(input, 'utf8')
const width = Number(svg.match(/<svg[^>]*\swidth="(\d+)"/)?.[1] ?? 900)
const height = Number(svg.match(/<svg[^>]*\sheight="(\d+)"/)?.[1] ?? 500)

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' })
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(scaleArg ?? 2) })
await page.setContent(`<body style="margin:0;background:#fff">${svg}</body>`)
await page.screenshot({ path: path.resolve(output), clip: { x: 0, y: 0, width, height } })
await browser.close()
console.log(`${path.basename(input)} → ${output} (${width}×${height})`)
